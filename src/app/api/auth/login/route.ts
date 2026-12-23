import { get } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { createSession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = str(body.email, 120).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) throw new ApiError(400, "Email and password are required.");

    const user = await get<{ id: number; name: string; email: string; role: "admin" | "customer"; status: string; created_at: string; password_hash: string }>(
      "SELECT id, name, email, role, status, created_at, password_hash FROM users WHERE email = ?",
      email
    );
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new ApiError(401, "Incorrect email or password.");
    }
    if (user.status !== "active") {
      throw new ApiError(403, "This account is deactivated. Please contact the front desk.");
    }
    await createSession(user.id);
    return json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      redirect: user.role === "admin" ? "/admin" : "/dashboard",
    });
  } catch (err) {
    return handleError(err);
  }
}
