import { requireAdmin } from "@/lib/auth";
import { handleError, json } from "@/lib/http";
import { getNowPlaying } from "@/lib/reports";

export async function GET() {
  try {
    await requireAdmin();
    return json({ serverNow: new Date().toISOString(), nowPlaying: await getNowPlaying() });
  } catch (err) {
    return handleError(err);
  }
}
