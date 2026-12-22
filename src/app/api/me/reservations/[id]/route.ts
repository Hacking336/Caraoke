import { requireUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getSettings } from "@/lib/settings";
import { manilaToUtc, manilaToday, formatPrettyDate } from "@/lib/time";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const resId = Number(id);
    const reservation = get<{ id: number; customer_id: number; room_id: number; date: string; start_time: string; end_time: string; status: string; room_name: string }>(
      `SELECT r.id, r.customer_id, r.room_id, r.date, r.start_time, r.end_time, r.status, rm.name AS room_name
       FROM reservations r JOIN rooms rm ON rm.id = r.room_id WHERE r.id = ?`,
      resId
    );
    if (!reservation || reservation.customer_id !== user.id) throw new ApiError(404, "Reservation not found.");
    const body = await readJson(req);
    const action = str(body.action, 20);
    if (action !== "cancel") throw new ApiError(400, "Unknown reservation action.");
    if (!["pending", "approved"].includes(reservation.status)) throw new ApiError(409, "This reservation can no longer be cancelled.");

    const settings = getSettings();
    const cancelHours = Number(settings.reservation_cancel_hours) || 0;
    if (reservation.status === "approved" && cancelHours > 0) {
      const startAt = manilaToUtc(reservation.date, reservation.start_time).getTime();
      if (Date.now() > startAt - cancelHours * 3600000) {
        throw new ApiError(409, `Reservations can only be cancelled at least ${cancelHours} hour(s) before the start time. Please call the front desk.`);
      }
    }
    run("UPDATE reservations SET status = 'cancelled' WHERE id = ?", resId);
    if (reservation.date === manilaToday()) {
      const others = get<{ c: number }>("SELECT COUNT(*) AS c FROM reservations WHERE room_id = ? AND date = ? AND status = 'approved'", reservation.room_id, reservation.date)?.c ?? 0;
      if (others === 0) run("UPDATE rooms SET status = 'available' WHERE id = ? AND status = 'reserved'", reservation.room_id);
    }
    logActivity({
      type: "reservation_cancelled",
      message: `Reservation cancelled by customer: ${user.name} · ${reservation.room_name} · ${formatPrettyDate(reservation.date)}`,
      roomId: reservation.room_id,
      userId: user.id,
    });
    return json({ ok: true, message: "Reservation cancelled." });
  } catch (err) {
    return handleError(err);
  }
}
