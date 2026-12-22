import { requireUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson } from "@/lib/http";
import { getActiveSessionForUser, normalizePending, enqueueSong, type QueueRow } from "@/lib/queue";
import { buildPlayerState } from "@/lib/player";
import { getSettings } from "@/lib/settings";
import { logActivity } from "@/lib/activity";

export async function GET() {
  try {
    const user = await requireUser();
    return json(buildPlayerState(user.id));
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const songId = num(body.songId, 0);
    if (!songId) throw new ApiError(400, "Please choose a song.");
    const session = getActiveSessionForUser(user.id);
    if (!session) {
      throw new ApiError(409, "You need an active room session before requesting a song. Start a session in Room Info.");
    }
    const settings = getSettings();
    const maxQueue = Number(settings.queue_max_per_session) || 8;
    const pendingCount = get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE session_id = ? AND status = 'pending'", session.id)?.c ?? 0;
    if (pendingCount >= maxQueue) {
      throw new ApiError(409, `Your queue is full (${maxQueue} songs waiting). Please wait for a song to finish.`);
    }
    const result = enqueueSong({ session, userId: user.id, songId });
    const song = result.song;
    let message: string;
    if (result.startedPlaying) {
      message = `"${song.title}" is now up first. Open Now Singing to start the karaoke player.`;
    } else {
      message = `"${song.title}" added to the queue at position ${result.position}.`;
    }
    if (song.audio_status === "unavailable") {
      message += " Note: licensed audio is not configured for this song yet.";
    }
    return json({
      ok: true,
      message,
      entryId: result.entryId,
      position: result.position,
      startedPlaying: result.startedPlaying,
      state: buildPlayerState(user.id),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const id = num(url.searchParams.get("id"), 0);
    const session = getActiveSessionForUser(user.id);
    if (!session) throw new ApiError(409, "No active session.");
    const entry = get<QueueRow>("SELECT * FROM song_queue WHERE id = ?", id);
    if (!entry || entry.session_id !== session.id) throw new ApiError(404, "Queue entry not found.");
    if (entry.requested_by !== user.id) throw new ApiError(403, "You can only remove songs that you requested.");
    if (entry.status !== "pending") throw new ApiError(409, "Only waiting songs can be removed here. Use Skip to end the current song.");
    const song = get<{ title: string }>("SELECT title FROM songs WHERE id = ?", entry.song_id);
    run("UPDATE song_queue SET status = 'removed', ended_at = ? WHERE id = ?", new Date().toISOString(), entry.id);
    normalizePending(session.id);
    logActivity({ type: "song_removed", message: `"${song?.title ?? "Song"}" removed from queue by customer`, roomId: session.room_id, userId: user.id });
    return json({ ok: true, message: `Removed "${song?.title ?? "song"}" from the queue.`, state: buildPlayerState(user.id) });
  } catch (err) {
    return handleError(err);
  }
}
