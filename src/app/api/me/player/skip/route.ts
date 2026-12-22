import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { ApiError, handleError, json, num, readJson } from "@/lib/http";
import { finishCurrent, getActiveSessionForUser, type QueueRow } from "@/lib/queue";
import { buildPlayerState } from "@/lib/player";
import { getSettings } from "@/lib/settings";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const settings = getSettings();
    if (settings.allow_customer_skip !== "true") throw new ApiError(403, "Skipping songs is disabled. Please ask staff for help.");
    const body = await readJson(req);
    const queueId = num(body.queueId, 0);
    const session = getActiveSessionForUser(user.id);
    if (!session) throw new ApiError(409, "No active session.");
    const entry = get<QueueRow>("SELECT * FROM song_queue WHERE id = ? AND session_id = ? AND status = 'playing'", queueId, session.id);
    if (!entry) throw new ApiError(404, "This song is no longer playing.");
    const result = finishCurrent(session.id, "skipped", { actorId: user.id, reason: "skipped by customer" });
    return json({
      ok: true,
      message: result ? `Skipped "${result.finishedSong.title}".` : "Queue is empty.",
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
