import { getCurrentUser } from "@/lib/auth";
import { get, run, transaction } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return json({ user });
  } catch (err) {
    return handleError(err);
  }
}

/** Update the signed-in user's own profile (name, phone). */
export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new ApiError(401, "Please sign in to continue.");
    const body = await readJson(req);
    const name = str(body.name, 80);
    const phone = str(body.phone, 30);
    if (name.length < 2) throw new ApiError(400, "Please enter your full name.");
    transaction(() => {
      run("UPDATE users SET name = ? WHERE id = ?", name, user.id);
      if (user.role === "customer") {
        run(
          "INSERT INTO customer_profiles (user_id, phone, joined_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET phone = excluded.phone",
          user.id,
          phone || null,
          new Date().toISOString()
        );
      }
    });
    return json({ ok: true, user: { ...user, name } });
  } catch (err) {
    return handleError(err);
  }
}

/** Change password (used by both dashboards). */
export async function PUT(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new ApiError(401, "Please sign in to continue.");
    const body = await readJson(req);
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (newPassword.length < 8) throw new ApiError(400, "New password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) throw new ApiError(400, "Password must contain letters and numbers.");
    const row = get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) throw new ApiError(400, "Current password is incorrect.");
    run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(newPassword), user.id);
    return json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
