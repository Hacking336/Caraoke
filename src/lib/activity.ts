import { all, get, run } from "./db";

export type ActivityRow = {
  id: number;
  type: string;
  message: string;
  user_id: number | null;
  is_demo: number;
  created_at: string;
  user_name?: string | null;
};

export async function logActivity(input: {
  type: string;
  message: string;
  userId?: number | null;
  isDemo?: boolean;
}): Promise<void> {
  await run(
    "INSERT INTO activity_logs (type, message, user_id, is_demo, created_at) VALUES (?, ?, ?, ?, ?)",
    input.type,
    input.message,
    input.userId ?? null,
    input.isDemo ? 1 : 0,
    new Date().toISOString()
  );
}

export async function getRecentActivity(limit = 12): Promise<ActivityRow[]> {
  return all<ActivityRow>(
    `SELECT a.id, a.type, a.message, a.user_id, a.is_demo, a.created_at, u.name AS user_name
     FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
     ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    limit
  );
}

export async function countActiveAdmins(): Promise<number> {
  const row = await get<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'");
  return Number(row?.c ?? 0);
}
