import { all, get, run } from "./db";

export type ActivityRow = {
  id: number;
  type: string;
  message: string;
  room_id: number | null;
  user_id: number | null;
  is_demo: number;
  created_at: string;
  room_name?: string | null;
};

export function logActivity(input: {
  type: string;
  message: string;
  roomId?: number | null;
  userId?: number | null;
  isDemo?: boolean;
}): void {
  run(
    "INSERT INTO activity_logs (type, message, room_id, user_id, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    input.type,
    input.message,
    input.roomId ?? null,
    input.userId ?? null,
    input.isDemo ? 1 : 0,
    new Date().toISOString()
  );
}

export function getRecentActivity(limit = 12): ActivityRow[] {
  return all<ActivityRow>(
    `SELECT a.id, a.type, a.message, a.room_id, a.user_id, a.is_demo, a.created_at, r.name AS room_name
     FROM activity_logs a LEFT JOIN rooms r ON r.id = a.room_id
     ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    limit
  );
}

export function countActiveAdmins(): number {
  const row = get<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'");
  return row?.c ?? 0;
}
