import { get, run } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { randomToken, sha256 } from "@/lib/password";
import { getSettings } from "@/lib/settings";

/** Create a password reset token. Demo mode returns the link directly because no mail service is configured. */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = str(body.email, 120).toLowerCase();
    if (!email) throw new ApiError(400, "Please enter your email address.");
    const user = await get<{ id: number; status: string }>("SELECT id, status FROM users WHERE email = ?", email);
    const settings = await getSettings();
    if (!user || user.status !== "active") {
      return json({ message: "If that email is registered, a reset link has been created." });
    }
    await run("DELETE FROM password_resets WHERE user_id = ?", user.id);
    const token = randomToken(24);
    const now = new Date();
    await run(
      "INSERT INTO password_resets (token_hash, user_id, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)",
      sha256(token),
      user.id,
      new Date(now.getTime() + 3600000).toISOString(),
      now.toISOString()
    );
    const resetUrl = `/reset-password?token=${token}`;
    if (settings.demo_mode === "true") {
      return json({ message: "Reset link created. Email delivery is not configured, so use this link directly.", resetUrl });
    }
    return json({ message: "If that email is registered, a reset link has been created." });
  } catch (err) {
    return handleError(err);
  }
}
