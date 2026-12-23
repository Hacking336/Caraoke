import { requireAdmin } from "@/lib/auth";
import { all } from "@/lib/db";
import { handleError, json } from "@/lib/http";

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim();
    const role = url.searchParams.get("role") || "all";
    const status = url.searchParams.get("status") || "all";
    const where: string[] = ["1 = 1"];
    const params: unknown[] = [new Date().toISOString()];
    if (q) {
      where.push("(u.name ILIKE ? OR u.email ILIKE ?)");
      const like = `%${q}%`;
      params.push(like, like);
    }
    if (role !== "all") {
      where.push("u.role = ?");
      params.push(role);
    }
    if (status !== "all") {
      where.push("u.status = ?");
      params.push(status);
    }
    const users = await all<{ id: number; name: string; email: string; role: string; status: string; created_at: string; sessions: number }>(
      `SELECT u.id, u.name, u.email, u.role, u.status, u.created_at,
              (SELECT COUNT(*) FROM auth_sessions a WHERE a.user_id = u.id AND a.expires_at > ?) AS sessions
       FROM users u WHERE ${where.join(" AND ")} ORDER BY CASE u.role WHEN 'admin' THEN 0 ELSE 1 END, u.name ASC`,
      ...params
    );
    return json({ users });
  } catch (err) {
    return handleError(err);
  }
}
