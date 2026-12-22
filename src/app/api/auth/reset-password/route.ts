import { get, run, transaction } from "@/lib/db";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { hashPassword, sha256 } from "@/lib/password";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const token = typeof body.token === "string" ? body.token : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!token) throw new ApiError(400, "Reset token is missing.");
    if (password.length < 8) throw new ApiError(400, "Password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new ApiError(400, "Password must contain letters and numbers.");

    const row = get<{ token_hash: string; user_id: number; expires_at: string; used: number }>(
      "SELECT token_hash, user_id, expires_at, used FROM password_resets WHERE token_hash = ?",
      sha256(token)
    );
    if (!row || row.used || row.expires_at < new Date().toISOString()) {
      throw new ApiError(400, "This reset link is invalid or has expired. Please request a new one.");
    }
    transaction(() => {
      run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(password), row.user_id);
      run("UPDATE password_resets SET used = 1 WHERE token_hash = ?", row.token_hash);
      run("DELETE FROM auth_sessions WHERE user_id = ?", row.user_id);
    });
    return json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
