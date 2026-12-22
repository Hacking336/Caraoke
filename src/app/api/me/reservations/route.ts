import { requireUser } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getSettings } from "@/lib/settings";
import { addDaysStr, formatPrettyDate, manilaToday } from "@/lib/time";
import { checkConflict } from "@/lib/reservations";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function GET() {
  try {
    const user = await requireUser();
    const reservations = all<{
      id: number; room_id: number; room_name: string; date: string; start_time: string; end_time: string; guests: number; status: string; payment_status: string; notes: string | null; created_at: string;
    }>(
      `SELECT r.id, r.room_id, rm.name AS room_name, r.date, r.start_time, r.end_time, r.guests, r.status, r.payment_status, r.notes, r.created_at
       FROM reservations r JOIN rooms rm ON rm.id = r.room_id
       WHERE r.customer_id = ? ORDER BY r.date DESC, r.start_time DESC LIMIT 40`,
      user.id
    );
    return json({ reservations });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const roomId = num(body.room_id, 0);
    const date = str(body.date, 10);
    const start = str(body.start_time, 5);
    const end = str(body.end_time, 5);
    const guests = Math.round(num(body.guests, 0));
    const notes = str(body.notes, 300);
    const settings = getSettings();
    const today = manilaToday();

    const room = get<{ id: number; name: string; capacity: number; status: string; is_active: number }>("SELECT id, name, capacity, status, is_active FROM rooms WHERE id = ?", roomId);
    if (!room || !room.is_active) throw new ApiError(404, "Room not found.");
    if (room.status === "maintenance") throw new ApiError(409, "This room is under maintenance. Please choose another room.");
    if (!DATE_RE.test(date)) throw new ApiError(400, "Please choose a valid date.");
    if (!TIME_RE.test(start) || !TIME_RE.test(end)) throw new ApiError(400, "Please enter valid start and end times (HH:MM).");
    if (end <= start) throw new ApiError(400, "End time must be after start time.");
    if (date < today) throw new ApiError(400, "Reservation date cannot be in the past.");
    const maxDays = Number(settings.reservation_max_advance_days) || 14;
    if (date > addDaysStr(today, maxDays)) throw new ApiError(400, `Reservations can be made up to ${maxDays} days ahead.`);
    const minHours = Number(settings.reservation_min_hours) || 1;
    const durationHours = (Number(end.slice(0, 2)) * 60 + Number(end.slice(3)) - (Number(start.slice(0, 2)) * 60 + Number(start.slice(3)))) / 60;
    if (durationHours < minHours) throw new ApiError(400, `The minimum reservation is ${minHours} hour(s).`);
    if (guests < 1 || guests > room.capacity) throw new ApiError(400, `${room.name} can hold 1 to ${room.capacity} guests.`);
    if (checkConflict(roomId, date, start, end)) throw new ApiError(409, `${room.name} is already reserved at that time. Please choose another time or room.`);

    const activeCount = get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM reservations WHERE customer_id = ? AND status IN ('pending','approved')",
      user.id
    )?.c ?? 0;
    if (activeCount >= 5) throw new ApiError(409, "You already have 5 open reservations. Please cancel one before booking again.");

    const autoApprove = settings.reservation_requires_approval !== "true";
    const status = autoApprove ? "approved" : "pending";
    const res = run(
      "INSERT INTO reservations (customer_id, room_id, date, start_time, end_time, guests, status, payment_status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?)",
      user.id, roomId, date, start, end, guests, status, notes || null, new Date().toISOString()
    );
    if (status === "approved" && date === today && room.status === "available") {
      run("UPDATE rooms SET status = 'reserved' WHERE id = ?", roomId);
    }
    logActivity({
      type: "reservation_created",
      message: `Reservation ${status}: ${user.name} · ${room.name} · ${formatPrettyDate(date)} ${start}–${end}`,
      roomId,
      userId: user.id,
    });
    return json(
      {
        ok: true,
        id: res.lastId,
        status,
        message:
          status === "approved"
            ? `Reservation confirmed for ${room.name} on ${formatPrettyDate(date)}, ${start}–${end}.`
            : `Reservation request sent for ${room.name} on ${formatPrettyDate(date)}, ${start}–${end}. It is pending admin approval.`,
      },
      201
    );
  } catch (err) {
    return handleError(err);
  }
}
