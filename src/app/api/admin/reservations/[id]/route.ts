import { requireAdmin } from "@/lib/auth";
import { get, run, transaction } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getActiveSessionForRoom, type SessionRow } from "@/lib/queue";
import { checkoutSession } from "@/lib/player";
import { formatPrettyDate, manilaDateTimeToUtc, manilaToday } from "@/lib/time";
import { checkConflict } from "@/lib/reservations";

type Ctx = { params: Promise<{ id: string }> };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

type ResRow = {
  id: number; customer_id: number; room_id: number; date: string; start_time: string; end_time: string; guests: number;
  status: string; payment_status: string; notes: string | null; reservation_status?: string;
};

function getRes(id: number) {
  return get<ResRow & { customer_name: string; room_name: string; room_rate: number; room_status: string; room_active: number }>(
    `SELECT r.*, u.name AS customer_name, rm.name AS room_name, rm.hourly_rate AS room_rate, rm.status AS room_status, rm.is_active AS room_active
     FROM reservations r JOIN users u ON u.id = r.customer_id JOIN rooms rm ON rm.id = r.room_id WHERE r.id = ?`,
    id
  );
}

function releaseRoomIfReserved(roomId: number) {
  const today = manilaToday();
  const others = get<{ c: number }>(
    "SELECT COUNT(*) AS c FROM reservations WHERE room_id = ? AND date = ? AND status = 'approved'",
    roomId,
    today
  )?.c ?? 0;
  if (others === 0) {
    run("UPDATE rooms SET status = 'available' WHERE id = ? AND status = 'reserved'", roomId);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    const { id } = await ctx.params;
    const resId = Number(id);
    const res = getRes(resId);
    if (!res) throw new ApiError(404, "Reservation not found.");
    const body = await readJson(req);
    const action = str(body.action, 30);
    const today = manilaToday();

    if (action === "approve") {
      if (res.status !== "pending") throw new ApiError(409, "Only pending reservations can be approved.");
      run("UPDATE reservations SET status = 'approved' WHERE id = ?", resId);
      if (res.date === today && res.room_active && res.room_status === "available") {
        run("UPDATE rooms SET status = 'reserved' WHERE id = ?", res.room_id);
      }
      logActivity({ type: "reservation_approved", message: `Reservation approved: ${res.customer_name} · ${res.room_name} · ${formatPrettyDate(res.date)} ${res.start_time}–${res.end_time}`, roomId: res.room_id, userId: res.customer_id });
      return json({ ok: true, message: "Reservation approved." });
    }
    if (action === "reject") {
      if (res.status !== "pending") throw new ApiError(409, "Only pending reservations can be rejected.");
      run("UPDATE reservations SET status = 'rejected' WHERE id = ?", resId);
      if (res.date === today) releaseRoomIfReserved(res.room_id);
      logActivity({ type: "reservation_rejected", message: `Reservation rejected: ${res.customer_name} · ${res.room_name}`, roomId: res.room_id, userId: res.customer_id });
      return json({ ok: true, message: "Reservation rejected." });
    }
    if (action === "cancel") {
      if (!["pending", "approved"].includes(res.status)) throw new ApiError(409, "This reservation can no longer be cancelled.");
      run("UPDATE reservations SET status = 'cancelled' WHERE id = ?", resId);
      if (res.date === today) releaseRoomIfReserved(res.room_id);
      logActivity({ type: "reservation_cancelled", message: `Reservation cancelled: ${res.customer_name} · ${res.room_name}`, roomId: res.room_id, userId: res.customer_id });
      return json({ ok: true, message: "Reservation cancelled." });
    }
    if (action === "check_in") {
      if (!["approved", "pending"].includes(res.status)) throw new ApiError(409, "Only approved reservations can be checked in.");
      if (res.date !== today) throw new ApiError(400, "Only today's reservations can be checked in. Edit the date first if needed.");
      if (!res.room_active) throw new ApiError(409, "The assigned room is inactive.");
      if (res.room_status === "maintenance") throw new ApiError(409, "The assigned room is under maintenance.");
      const activeSession = getActiveSessionForRoom(res.room_id);
      if (activeSession) throw new ApiError(409, `${res.room_name} already has an active session (session #${activeSession.id}).`);
      const now = new Date();
      const plannedEnd = manilaDateTimeToUtc(res.date, res.end_time);
      let sessionId = 0;
      transaction(() => {
        const ins = run(
          "INSERT INTO karaoke_sessions (room_id, customer_id, reservation_id, guest_count, started_at, planned_end_at, status) VALUES (?, ?, ?, ?, ?, ?, 'active')",
          res.room_id, res.customer_id, resId, res.guests, now.toISOString(), plannedEnd
        );
        sessionId = ins.lastId;
        run("UPDATE reservations SET status = 'checked_in' WHERE id = ?", resId);
        run("UPDATE rooms SET status = 'occupied' WHERE id = ?", res.room_id);
      });
      logActivity({ type: "check_in", message: `Customer checked in: ${res.customer_name} · ${res.room_name} (reservation #${resId})`, roomId: res.room_id, userId: res.customer_id });
      return json({ ok: true, sessionId, message: `${res.customer_name} checked in to ${res.room_name}.` });
    }
    if (action === "checkout") {
      if (res.status !== "checked_in") throw new ApiError(409, "Only checked-in reservations can be checked out.");
      const session = get<SessionRow>("SELECT * FROM karaoke_sessions WHERE reservation_id = ? AND status = 'active' LIMIT 1", resId);
      if (!session) throw new ApiError(409, "No active session is linked to this reservation.");
      const amount = body.amount === undefined || body.amount === "" ? undefined : num(body.amount, 0);
      const result = checkoutSession({ session, actorId: admin.id, method: str(body.method, 20) || "cash", amount, note: "Reservation session" });
      return json({ ok: true, ...result, message: `Checked out. Payment of ₱${result.amount.toLocaleString("en-PH")} recorded.` });
    }
    if (action === "mark_paid") {
      if (res.payment_status === "paid") throw new ApiError(409, "This reservation is already marked as paid.");
      const hours = Math.max(1, (Number(res.end_time.slice(0, 2)) * 60 + Number(res.end_time.slice(3)) - (Number(res.start_time.slice(0, 2)) * 60 + Number(res.start_time.slice(3)))) / 60);
      const amount = body.amount === undefined || body.amount === "" ? Math.round(hours * res.room_rate) : num(body.amount, 0);
      if (amount < 0) throw new ApiError(400, "Amount cannot be negative.");
      const method = ["cash", "gcash", "maya", "card"].includes(str(body.method, 20)) ? str(body.method, 20) : "cash";
      const now = new Date().toISOString();
      transaction(() => {
        run("INSERT INTO payments (reservation_id, customer_id, room_id, amount, method, status, note, paid_at, created_at) VALUES (?, ?, ?, ?, ?, 'completed', 'Reservation payment', ?, ?)", resId, res.customer_id, res.room_id, amount, method, now, now);
        run("UPDATE reservations SET payment_status = 'paid' WHERE id = ?", resId);
      });
      logActivity({ type: "payment_received", message: `Payment received: ₱${amount.toLocaleString("en-PH")} (${method}) · reservation #${resId} · ${res.room_name}`, roomId: res.room_id, userId: res.customer_id });
      return json({ ok: true, message: `Payment of ₱${amount.toLocaleString("en-PH")} recorded.` });
    }

    // Field edits
    if (!["pending", "approved"].includes(res.status)) throw new ApiError(409, "Only pending or approved reservations can be edited.");
    const roomId = body.room_id !== undefined ? num(body.room_id, 0) : res.room_id;
    const date = body.date !== undefined ? str(body.date, 10) : res.date;
    const start = body.start_time !== undefined ? str(body.start_time, 5) : res.start_time;
    const end = body.end_time !== undefined ? str(body.end_time, 5) : res.end_time;
    const guests = body.guests !== undefined ? Math.round(num(body.guests, 0)) : res.guests;
    const notes = body.notes !== undefined ? str(body.notes, 300) : res.notes ?? "";
    const room = get<{ id: number; name: string; capacity: number; status: string; is_active: number }>("SELECT id, name, capacity, status, is_active FROM rooms WHERE id = ?", roomId);
    if (!room || !room.is_active) throw new ApiError(400, "Please choose an active room.");
    if (!DATE_RE.test(date)) throw new ApiError(400, "Please choose a valid date.");
    if (!TIME_RE.test(start) || !TIME_RE.test(end)) throw new ApiError(400, "Please enter valid start and end times (HH:MM).");
    if (end <= start) throw new ApiError(400, "End time must be after start time.");
    if (date < today) throw new ApiError(400, "Reservation date cannot be in the past.");
    if (guests < 1 || guests > room.capacity) throw new ApiError(400, `${room.name} can hold 1 to ${room.capacity} guests.`);
    if (checkConflict(roomId, date, start, end, resId)) throw new ApiError(409, `${room.name} already has a reservation that overlaps this time.`);
    run("UPDATE reservations SET room_id = ?, date = ?, start_time = ?, end_time = ?, guests = ?, notes = ? WHERE id = ?", roomId, date, start, end, guests, notes || null, resId);
    if (res.date === today) releaseRoomIfReserved(res.room_id);
    if (res.status === "approved" && date === today && room.status === "available") run("UPDATE rooms SET status = 'reserved' WHERE id = ?", roomId);
    logActivity({ type: "reservation_updated", message: `Reservation #${resId} updated: ${res.customer_name} · ${room.name} · ${formatPrettyDate(date)} ${start}–${end}`, roomId, userId: res.customer_id });
    return json({ ok: true, message: "Reservation updated." });
  } catch (err) {
    return handleError(err);
  }
}
