import { requireAdmin } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getSettings } from "@/lib/settings";
import { addDaysStr, formatPrettyDate, manilaToday } from "@/lib/time";
import { checkConflict, listReservations } from "@/lib/reservations";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function GET(req: Request) {
  try {
    await requireAdmin();
    const url = new URL(req.url);
    const reservations = listReservations({
      status: url.searchParams.get("status"),
      date: url.searchParams.get("date"),
      q: url.searchParams.get("q"),
    });
    const customers = all<{ id: number; name: string; email: string }>("SELECT id, name, email FROM users WHERE role = 'customer' AND status = 'active' ORDER BY name ASC");
    const rooms = all<{ id: number; name: string; capacity: number; hourly_rate: number; status: string; is_active: number }>(
      "SELECT id, name, capacity, hourly_rate, status, is_active FROM rooms ORDER BY name ASC"
    );
    return json({ reservations, customers, rooms, today: manilaToday() });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
    const body = await readJson(req);
    const customerId = num(body.customer_id, 0);
    const roomId = num(body.room_id, 0);
    const date = str(body.date, 10);
    const start = str(body.start_time, 5);
    const end = str(body.end_time, 5);
    const guests = Math.round(num(body.guests, 0));
    const notes = str(body.notes, 300);
    const settings = getSettings();
    const today = manilaToday();

    const customer = get<{ id: number; name: string; role: string; status: string }>("SELECT id, name, role, status FROM users WHERE id = ?", customerId);
    if (!customer || customer.role !== "customer") throw new ApiError(400, "Please choose a valid customer.");
    if (customer.status !== "active") throw new ApiError(400, "This customer account is inactive.");
    const room = get<{ id: number; name: string; capacity: number; status: string; is_active: number }>("SELECT id, name, capacity, status, is_active FROM rooms WHERE id = ?", roomId);
    if (!room || !room.is_active) throw new ApiError(400, "Please choose an active room.");
    if (!DATE_RE.test(date)) throw new ApiError(400, "Please choose a valid date.");
    if (!TIME_RE.test(start) || !TIME_RE.test(end)) throw new ApiError(400, "Please enter valid start and end times (HH:MM).");
    if (end <= start) throw new ApiError(400, "End time must be after start time.");
    if (guests < 1) throw new ApiError(400, "Number of guests must be at least 1.");
    if (guests > room.capacity) throw new ApiError(400, `${room.name} can hold up to ${room.capacity} guests.`);
    if (date < today) throw new ApiError(400, "Reservation date cannot be in the past.");
    const maxDays = Number(settings.reservation_max_advance_days) || 14;
    if (date > addDaysStr(today, maxDays)) throw new ApiError(400, `Reservations can be made up to ${maxDays} days ahead.`);
    if (checkConflict(roomId, date, start, end)) throw new ApiError(409, `${room.name} already has a reservation that overlaps this time.`);

    let status = "pending";
    if (body.status === "approved") status = "approved";
    else if (body.status === "pending") status = "pending";
    else if (settings.reservation_requires_approval !== "true") status = "approved";

    const res = run(
      "INSERT INTO reservations (customer_id, room_id, date, start_time, end_time, guests, status, payment_status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?)",
      customerId, roomId, date, start, end, guests, status, notes || null, new Date().toISOString()
    );
    if (status === "approved" && date === today && room.status === "available") {
      run("UPDATE rooms SET status = 'reserved' WHERE id = ?", roomId);
    }
    logActivity({
      type: "reservation_created",
      message: `Reservation ${status}: ${customer.name} · ${room.name} · ${formatPrettyDate(date)} ${start}–${end}`,
      roomId,
      userId: customerId,
    });
    return json({ ok: true, id: res.lastId, message: `Reservation created for ${customer.name} (${status}).` }, 201);
  } catch (err) {
    return handleError(err);
  }
}
