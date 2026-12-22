import { get, run, transaction } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { createSession } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { logActivity } from "@/lib/activity";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const name = str(body.name, 80);
    const email = str(body.email, 120).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const phone = str(body.phone, 30);

    if (name.length < 2) throw new ApiError(400, "Please enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Please enter a valid email address.");
    if (password.length < 8) throw new ApiError(400, "Password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new ApiError(400, "Password must contain letters and numbers.");

    const existing = get<{ id: number }>("SELECT id FROM users WHERE email = ?", email);
    if (existing) throw new ApiError(409, "An account with this email already exists.");

    const now = new Date().toISOString();
    const userId = transaction(() => {
      const res = run(
        "INSERT INTO users (email, password_hash, name, role, status, created_at) VALUES (?, ?, ?, 'customer', 'active', ?)",
        email,
        hashPassword(password),
        name,
        now
      );
      run("INSERT INTO customer_profiles (user_id, phone, tier, joined_at) VALUES (?, ?, 'Regular', ?)", res.lastId, phone || null, now);
      return res.lastId;
    });
    logActivity({ type: "customer_registered", message: `New customer account: ${name}`, userId });
    await createSession(userId);
    return json({ user: { id: userId, name, email, role: "customer" }, redirect: "/dashboard" }, 201);
  } catch (err) {
    return handleError(err);
  }
}
