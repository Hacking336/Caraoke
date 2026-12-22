import { requireAdmin } from "@/lib/auth";
import { all } from "@/lib/db";
import { handleError, json } from "@/lib/http";

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim();
    const status = url.searchParams.get("status") || "all";
    const where: string[] = ["u.role = 'customer'"];
    const params: unknown[] = [];
    if (q) {
      where.push("(u.name LIKE ? OR u.email LIKE ? OR cp.phone LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (status !== "all") {
      where.push("u.status = ?");
      params.push(status);
    }
    const customers = all<{
      id: number; name: string; email: string; status: string; created_at: string; phone: string | null; tier: string | null;
      sessions: number; spent: number; last_visit: string | null; favorites: number; reservations: number; active_room: string | null;
    }>(
      `SELECT u.id, u.name, u.email, u.status, u.created_at, cp.phone, cp.tier,
              (SELECT COUNT(*) FROM karaoke_sessions ks WHERE ks.customer_id = u.id) AS sessions,
              (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.customer_id = u.id AND p.status = 'completed') AS spent,
              (SELECT MAX(ks.started_at) FROM karaoke_sessions ks WHERE ks.customer_id = u.id) AS last_visit,
              (SELECT COUNT(*) FROM favorites f WHERE f.user_id = u.id) AS favorites,
              (SELECT COUNT(*) FROM reservations r WHERE r.customer_id = u.id) AS reservations,
              (SELECT rm.name FROM karaoke_sessions ks JOIN rooms rm ON rm.id = ks.room_id WHERE ks.customer_id = u.id AND ks.status = 'active' LIMIT 1) AS active_room
       FROM users u LEFT JOIN customer_profiles cp ON cp.user_id = u.id
       WHERE ${where.join(" AND ")}
       ORDER BY u.created_at DESC`,
      ...params
    );
    return json({ customers });
  } catch (err) {
    return handleError(err);
  }
}
