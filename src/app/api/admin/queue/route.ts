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
    const sessionId = num(url.searchParams.get("sessionId"), 0);

    const sessions = all<{
      id: number; roomId: number; roomName: string; customerId: number; customerName: string; startedAt: string; guestCount: number;
    }>(
      `SELECT ks.id, ks.room_id AS roomId, r.name AS roomName, ks.customer_id AS customerId, u.name AS customerName, ks.started_at AS startedAt, ks.guest_count AS guestCount
       FROM karaoke_sessions ks JOIN rooms r ON r.id = ks.room_id JOIN users u ON u.id = ks.customer_id
       WHERE ks.status = 'active' ORDER BY r.name ASC`
    );

    let selected = sessionId || sessions[0]?.id || 0;
    const session = sessions.find((s) => s.id === selected) ?? sessions[0] ?? null;
    if (session) selected = session.id;

    let current = null;
    let pending: unknown[] = [];
    if (session) {
      const playing: QueueRow | null = getPlayingEntry(session.id);
      if (playing) {
        const song = getSong(playing.song_id);
        const player = get<{ name: string }>("SELECT name FROM users WHERE id = ?", playing.requested_by);
        if (song) {
          current = {
            queueId: playing.id,
            requestedBy: playing.requested_by,
            requestedByName: player?.name ?? "Customer",
            startedAt: playing.started_at,
            playback: effectivePlayback(playing, song.duration_seconds),
            song,
            hasLyrics: Boolean(getLyrics(song.id)),
          };
        }
      }
      pending = getPendingQueue(session.id).map((q, idx) => ({
        queueId: q.id,
        position: idx + 1,
        requestedBy: q.requested_by,
        requestedByName: q.requested_by_name,
        createdAt: q.created_at,
        song: q.song,
      }));
    }
    return json({ sessions, session, current, pending });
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
    const entry = get<QueueRow>("SELECT * FROM song_queue WHERE id = ?", entryId);
    if (!entry) throw new ApiError(404, "Queue entry not found.");
    const song = getSong(entry.song_id);
    const session = get<{ id: number; room_id: number; status: string }>("SELECT id, room_id, status FROM karaoke_sessions WHERE id = ?", entry.session_id);
    if (!session) throw new ApiError(404, "Session not found.");
    if (session.status !== "active") throw new ApiError(409, "This session has already ended.");
    const title = song?.title ?? "Song";

    if (action === "skip_current") {
      if (entry.status !== "playing") throw new ApiError(400, "Only the currently playing song can be skipped.");
      finishCurrent(entry.session_id, "skipped", { actorId: admin.id, reason: "skipped by admin" });
      return json({ ok: true, message: `Skipped "${title}".` });
    }

    if (entry.status !== "pending") {
      throw new ApiError(400, "This queue entry is no longer pending.");
    }

    if (action === "remove") {
      run("UPDATE song_queue SET status = 'removed', ended_at = ? WHERE id = ?", new Date().toISOString(), entry.id);
      normalizePending(entry.session_id);
      logActivity({ type: "song_removed", message: `"${title}" removed from queue by admin`, roomId: session.room_id, userId: entry.requested_by });
      return json({ ok: true, message: `Removed "${title}" from the queue.` });
    }

    const pending = all<{ id: number; position: number }>(
      "SELECT id, position FROM song_queue WHERE session_id = ? AND status = 'pending' ORDER BY position ASC, id ASC",
      entry.session_id
    );
    const idx = pending.findIndex((p) => p.id === entry.id);
    if (idx === -1) throw new ApiError(400, "This queue entry is no longer pending.");

    if (action === "move_up") {
      if (idx === 0) throw new ApiError(400, "This song is already next in the queue.");
      const tmp = pending[idx - 1].position;
      pending[idx - 1].position = pending[idx].position;
      pending[idx].position = tmp;
      for (const p of pending) run("UPDATE song_queue SET position = ? WHERE id = ?", p.position, p.id);
      normalizePending(entry.session_id);
      logActivity({ type: "queue_reordered", message: `"${title}" moved up in the queue`, roomId: session.room_id });
      return json({ ok: true, message: `Moved "${title}" up.` });
    }
    if (action === "move_down") {
      if (idx === pending.length - 1) throw new ApiError(400, "This song is already last in the queue.");
      const tmp = pending[idx + 1].position;
      pending[idx + 1].position = pending[idx].position;
      pending[idx].position = tmp;
      for (const p of pending) run("UPDATE song_queue SET position = ? WHERE id = ?", p.position, p.id);
      normalizePending(entry.session_id);
      logActivity({ type: "queue_reordered", message: `"${title}" moved down in the queue`, roomId: session.room_id });
      return json({ ok: true, message: `Moved "${title}" down.` });
    }
    if (action === "move_next") {
      const minPos = Math.min(...pending.map((p) => p.position));
      run("UPDATE song_queue SET position = ? WHERE id = ?", minPos - 1, entry.id);
      normalizePending(entry.session_id);
      logActivity({ type: "queue_reordered", message: `"${title}" moved to next in the queue`, roomId: session.room_id });
      return json({ ok: true, message: `"${title}" is now next.` });
    }

    throw new ApiError(400, "Unknown queue action.");
  } catch (err) {
    return handleError(err);
  }
}
