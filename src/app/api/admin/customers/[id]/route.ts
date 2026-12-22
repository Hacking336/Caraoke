import { requireAdmin } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const userId = Number(id);
    const customer = get<{
      id: number; name: string; email: string; status: string; created_at: string; phone: string | null; tier: string | null; notes: string | null; joined_at: string | null;
    }>(
      `SELECT u.id, u.name, u.email, u.status, u.created_at, cp.phone, cp.tier, cp.notes, cp.joined_at
       FROM users u LEFT JOIN customer_profiles cp ON cp.user_id = u.id WHERE u.id = ? AND u.role = 'customer'`,
      userId
    );
    if (!customer) throw new ApiError(404, "Customer not found.");

    const stats = {
      plays: get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history WHERE user_id = ?", userId)?.c ?? 0,
      spent: get<{ s: number | null }>("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE customer_id = ? AND status = 'completed'", userId)?.s ?? 0,
      favorites: get<{ c: number }>("SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?", userId)?.c ?? 0,
      queue: get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE user_id = ? AND status = 'pending'", userId)?.c ?? 0,
    };

    const plays = all<{ id: number; title: string; artist: string; played_at: string }>(
      `SELECT ph.id, s.title, s.artist, ph.played_at
       FROM play_history ph JOIN songs s ON s.id = ph.song_id
       WHERE ph.user_id = ? ORDER BY ph.played_at DESC LIMIT 20`,
      userId
    );
    const payments = all<{ id: number; amount: number; method: string; status: string; paid_at: string }>(
      `SELECT p.id, p.amount, p.method, p.status, p.paid_at
       FROM payments p WHERE p.customer_id = ? ORDER BY p.paid_at DESC LIMIT 12`,
      userId
    );
    const favorites = all<{ id: number; title: string; artist: string }>(
      "SELECT s.id, s.title, s.artist FROM favorites f JOIN songs s ON s.id = f.song_id WHERE f.user_id = ? ORDER BY f.created_at DESC",
      userId
    );
    return json({ customer, stats, plays, payments, favorites });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const userId = Number(id);
    const user = get<{ id: number; name: string; role: string; status: string }>("SELECT id, name, role, status FROM users WHERE id = ?", userId);
    if (!user || user.role !== "customer") throw new ApiError(404, "Customer not found.");
    const body = await readJson(req);
    const status = str(body.status, 20);
    if (!["active", "inactive"].includes(status)) throw new ApiError(400, "Status must be active or inactive.");
    const notes = body.notes !== undefined ? str(body.notes, 500) : undefined;
    run("UPDATE users SET status = ? WHERE id = ?", status, userId);
    if (status === "inactive") {
      run("DELETE FROM auth_sessions WHERE user_id = ?", userId);
    }
    if (notes !== undefined) {
      run("UPDATE customer_profiles SET notes = ? WHERE user_id = ?", notes || null, userId);
    }
    logActivity({ type: status === "inactive" ? "customer_deactivated" : "customer_activated", message: `Customer ${user.name} ${status === "inactive" ? "deactivated" : "reactivated"}`, userId });
    return json({ ok: true, message: `${user.name} is now ${status}.` });
  } catch (err) {
    return handleError(err);
  }
}
