import { requireUser } from "@/lib/auth";
import { handleError, json } from "@/lib/http";
import { buildPlayerState } from "@/lib/player";
import { getSettings } from "@/lib/settings";

export async function GET() {
  try {
    const user = await requireUser();
    const settings = await getSettings();
    return json({
      ...(await buildPlayerState(user.id)),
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
