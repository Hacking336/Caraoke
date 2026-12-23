import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { handleError, json, num, readJson } from "@/lib/http";
import { finishCurrent, type QueueRow } from "@/lib/queue";
import { buildPlayerState } from "@/lib/player";
import { getSettings } from "@/lib/settings";

/** Called by the player when a song reaches its end. Saves play history and advances the queue. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const queueId = num(body.queueId, 0);
    const playedSeconds = Math.max(0, num(body.playedSeconds, 0));
    const entry = await get<QueueRow>("SELECT * FROM song_queue WHERE id = ? AND user_id = ? AND status = 'playing'", queueId, user.id);
    if (!entry) {
      // Already advanced (for example by an admin). Return the current state.
      return json({ ok: true, alreadyHandled: true, state: await buildPlayerState(user.id) });
    }
    const result = await finishCurrent(user.id, "completed", { playedSeconds, actorId: user.id });
    const settings = await getSettings();
    return json({
      ok: true,
      message: result ? `"${result.finishedSong.title}" finished. Play history saved.` : "Queue is empty.",
      state: await buildPlayerState(user.id),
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
