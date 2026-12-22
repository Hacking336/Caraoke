import { all, get } from "./db";

export type ReservationView = {
  id: number;
  customer_id: number;
  room_id: number;
  date: string;
  start_time: string;
  end_time: string;
  guests: number;
  status: string;
  payment_status: string;
  notes: string | null;
  created_at: string;
  customer_name: string;
  customer_email: string;
  room_name: string;
  room_rate: number;
  paid_amount: number;
  active_session_id: number | null;
};

export function listReservations(filters: { status?: string | null; date?: string | null; q?: string | null }): ReservationView[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status && filters.status !== "all") {
    where.push("r.status = ?");
    params.push(filters.status);
  }
  if (filters.date) {
    where.push("r.date = ?");
    params.push(filters.date);
  }
  if (filters.q) {
    where.push("(u.name LIKE ? OR u.email LIKE ? OR rm.name LIKE ? OR r.date LIKE ?)");
    const like = `%${filters.q}%`;
    params.push(like, like, like, like);
  }
  return all<ReservationView>(
    `SELECT r.id, r.customer_id, r.room_id, r.date, r.start_time, r.end_time, r.guests, r.status, r.payment_status, r.notes, r.created_at,
            u.name AS customer_name, u.email AS customer_email, rm.name AS room_name, rm.hourly_rate AS room_rate,
            (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'completed') AS paid_amount,
            (SELECT ks.id FROM karaoke_sessions ks WHERE ks.reservation_id = r.id AND ks.status = 'active' LIMIT 1) AS active_session_id
     FROM reservations r JOIN users u ON u.id = r.customer_id JOIN rooms rm ON rm.id = r.room_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY r.date DESC, r.start_time DESC LIMIT 300`,
    ...params
  );
}

export function checkConflict(roomId: number, date: string, start: string, end: string, excludeId = 0): boolean {
  const conflict = get<{ id: number }>(
    `SELECT id FROM reservations WHERE room_id = ? AND date = ? AND status IN ('pending','approved','checked_in') AND id != ? AND start_time < ? AND end_time > ? LIMIT 1`,
    roomId,
    date,
    excludeId,
    end,
    start
  );
  return Boolean(conflict);
}
