import { requireUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson } from "@/lib/http";
import { getActiveSessionForUser, getSong, type QueueRow } from "@/lib/queue";

/** Playback heartbeat from the karaoke player so admin dashboards see the real position. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const queueId = num(body.queueId, 0);
    const position = Math.max(0, num(body.position, 0));
    const state = body.state === "playing" ? "playing" : "paused";
    const session = getActiveSessionForUser(user.id);
    if (!session) throw new ApiError(409, "No active session.");
    const entry = get<QueueRow>("SELECT * FROM song_queue WHERE id = ? AND session_id = ? AND status = 'playing'", queueId, session.id);
    if (!entry) throw new ApiError(404, "This song is no longer playing.");
    const song = getSong(entry.song_id);
    const duration = song?.duration_seconds ?? 0;
    const clamped = Math.min(Math.max(0, position), duration || position);
    const now = new Date().toISOString();
    run(
      "UPDATE song_queue SET playback_position = ?, playback_state = ?, playback_updated_at = ? WHERE id = ?",
      Math.round(clamped * 10) / 10,
      state,
      now,
      entry.id
    );
    return json({ ok: true, serverNow: now });
  } catch (err) {
    return handleError(err);
  }
}
