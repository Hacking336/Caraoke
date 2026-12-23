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
      where.push("(u.name ILIKE ? OR u.email ILIKE ? OR cp.phone ILIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (status !== "all") {
      where.push("u.status = ?");
      params.push(status);
    }
    const customers = await all<{
      id: number; name: string; email: string; status: string; created_at: string; phone: string | null; tier: string | null;
      plays: number; spent: number; last_visit: string | null; favorites: number;
    }>(
      `SELECT u.id, u.name, u.email, u.status, u.created_at, cp.phone, cp.tier,
              (SELECT COUNT(*) FROM play_history ph WHERE ph.user_id = u.id) AS plays,
              (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.customer_id = u.id AND p.status = 'completed') AS spent,
              (SELECT MAX(ph.played_at) FROM play_history ph WHERE ph.user_id = u.id) AS last_visit,
              (SELECT COUNT(*) FROM favorites f WHERE f.user_id = u.id) AS favorites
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
