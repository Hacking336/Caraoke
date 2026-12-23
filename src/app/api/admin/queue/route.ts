import { requireAdmin } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import {
  finishCurrent,
  getLyrics,
  getPendingQueue,
  getPlayingEntry,
  getSong,
  normalizePending,
  effectivePlayback,
  type QueueRow,
} from "@/lib/queue";

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    const userId = num(url.searchParams.get("userId"), 0);

    const users = await all<{ id: number; name: string }>(
      `SELECT u.id, u.name FROM users u WHERE u.role = 'customer' AND u.status = 'active' ORDER BY u.name ASC`
    );

    let selected = userId || users[0]?.id || 0;
    const user = users.find((u) => u.id === selected) ?? users[0] ?? null;
    if (user) selected = user.id;

    let current = null;
    let pending: unknown[] = [];
    if (user) {
      const playing: QueueRow | null = await getPlayingEntry(user.id);
      if (playing) {
        const song = await getSong(playing.song_id);
        const player = await get<{ name: string }>("SELECT name FROM users WHERE id = ?", playing.requested_by);
        if (song) {
          current = {
            queueId: playing.id,
            requestedBy: playing.requested_by,
            requestedByName: player?.name ?? "Customer",
            startedAt: playing.started_at,
            playback: effectivePlayback(playing, song.duration_seconds),
            song,
            hasLyrics: Boolean(await getLyrics(song.id)),
          };
        }
      }
      pending = (await getPendingQueue(user.id)).map((q, idx) => ({
        queueId: q.id,
        position: idx + 1,
        requestedBy: q.requested_by,
        requestedByName: q.requested_by_name ?? "Customer",
        createdAt: q.created_at,
        song: q.song,
      }));
    }
    return json({ users, user, current, pending });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    const body = await readJson(req);
    const action = str(body.action, 30);
    const entryId = num(body.entryId, 0);
    const entry = await get<QueueRow>("SELECT * FROM song_queue WHERE id = ?", entryId);
    if (!entry) throw new ApiError(404, "Queue entry not found.");
    const song = await getSong(entry.song_id);
    const title = song?.title ?? "Song";

    const userId = entry.user_id;

    if (action === "skip_current") {
      if (entry.status !== "playing") throw new ApiError(400, "Only the currently playing song can be skipped.");
      await finishCurrent(userId, "skipped", { actorId: admin.id, reason: "skipped by admin" });
      return json({ ok: true, message: `Skipped "${title}".` });
    }

    if (entry.status !== "pending") {
      throw new ApiError(400, "This queue entry is no longer pending.");
    }

    if (action === "remove") {
      await run("UPDATE song_queue SET status = 'removed', ended_at = ? WHERE id = ?", new Date().toISOString(), entry.id);
      await normalizePending(userId);
      await logActivity({ type: "song_removed", message: `"${title}" removed from queue by admin`, userId: entry.requested_by });
      return json({ ok: true, message: `Removed "${title}" from the queue.` });
    }

    const pending = await all<{ id: number; position: number }>(
      "SELECT id, position FROM song_queue WHERE user_id = ? AND status = 'pending' ORDER BY position ASC, id ASC",
      userId
    );
    const idx = pending.findIndex((p) => p.id === entry.id);
    if (idx === -1) throw new ApiError(400, "This queue entry is no longer pending.");

    if (action === "move_up") {
      if (idx === 0) throw new ApiError(400, "This song is already next in the queue.");
      const tmp = pending[idx - 1].position;
      pending[idx - 1].position = pending[idx].position;
      pending[idx].position = tmp;
      for (const p of pending) await run("UPDATE song_queue SET position = ? WHERE id = ?", p.position, p.id);
      await normalizePending(userId);
      await logActivity({ type: "queue_reordered", message: `"${title}" moved up in the queue`, userId: entry.requested_by });
      return json({ ok: true, message: `Moved "${title}" up.` });
    }
    if (action === "move_down") {
      if (idx === pending.length - 1) throw new ApiError(400, "This song is already last in the queue.");
      const tmp = pending[idx + 1].position;
      pending[idx + 1].position = pending[idx].position;
      pending[idx].position = tmp;
      for (const p of pending) await run("UPDATE song_queue SET position = ? WHERE id = ?", p.position, p.id);
      await normalizePending(userId);
      await logActivity({ type: "queue_reordered", message: `"${title}" moved down in the queue`, userId: entry.requested_by });
      return json({ ok: true, message: `Moved "${title}" down.` });
    }
    if (action === "move_next") {
      const minPos = Math.min(...pending.map((p) => p.position));
      await run("UPDATE song_queue SET position = ? WHERE id = ?", minPos - 1, entry.id);
      await normalizePending(userId);
      await logActivity({ type: "queue_reordered", message: `"${title}" moved to next in the queue`, userId: entry.requested_by });
      return json({ ok: true, message: `"${title}" is now next.` });
    }

    throw new ApiError(400, "Unknown queue action.");
  } catch (err) {
    return handleError(err);
  }
}
