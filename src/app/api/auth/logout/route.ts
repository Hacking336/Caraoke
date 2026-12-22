import { destroyCurrentSession, getCurrentUser } from "@/lib/auth";
import { handleError, json } from "@/lib/http";

export async function POST() {
  try {
    await destroyCurrentSession();
    return json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    return json({ user });
  } catch (err) {
    return handleError(err);
  }
}
