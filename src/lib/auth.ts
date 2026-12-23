import { cookies } from "next/headers";
import { get, run } from "./db";
import { ApiError } from "./http";
import { randomToken, sha256 } from "./password";

export type SessionUser = {
  id: number;
  email: string;
  name: string;
  role: "admin" | "customer";
  status: string;
  created_at: string;
};

export const SESSION_COOKIE = "caraoke_session";
const SESSION_DAYS = 7;

export async function createSession(userId: number): Promise<string> {
  const token = randomToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 3600 * 1000);
  await run(
    "INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    sha256(token),
    userId,
    expires.toISOString(),
    now.toISOString()
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
  return token;
}

export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await run("DELETE FROM auth_sessions WHERE token_hash = ?", sha256(token));
  }
  store.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const row = await get<SessionUser>(
      `SELECT u.id, u.email, u.name, u.role, u.status, u.created_at
       FROM auth_sessions a JOIN users u ON u.id = a.user_id
       WHERE a.token_hash = ? AND a.expires_at > ?`,
      sha256(token),
      new Date().toISOString()
    );
    if (!row || row.status !== "active") return null;
    return row;
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Please sign in to continue.");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw new ApiError(403, "Admin access is required.");
  return user;
}
