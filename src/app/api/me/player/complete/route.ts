import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { ApiError, handleError, json, num, readJson } from "@/lib/http";
import { finishCurrent, getActiveSessionForUser, type QueueRow } from "@/lib/queue";
import { buildPlayerState } from "@/lib/player";
import { getSettings } from "@/lib/settings";

/** Called by the player when a song reaches its end. Saves play history and advances the queue. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const queueId = num(body.queueId, 0);
    const playedSeconds = Math.max(0, num(body.playedSeconds, 0));
    const session = getActiveSessionForUser(user.id);
    if (!session) throw new ApiError(409, "No active session.");
    const entry = get<QueueRow>("SELECT * FROM song_queue WHERE id = ? AND session_id = ? AND status = 'playing'", queueId, session.id);
    if (!entry) {
      // Already advanced (for example by an admin). Return the current state.
      return json({ ok: true, alreadyHandled: true, state: buildPlayerState(user.id) });
    }
    const result = finishCurrent(session.id, "completed", { playedSeconds, actorId: user.id });
    const settings = getSettings();
    return json({
      ok: true,
      message: result ? `"${result.finishedSong.title}" finished. Play history saved.` : "Queue is empty.",
      state: buildPlayerState(user.id),
      prefs: {
        allow_customer_skip: settings.allow_customer_skip === "true",
        auto_advance_queue: settings.auto_advance_queue === "true",
        queue_max_per_session: Number(settings.queue_max_per_session) || 8,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
