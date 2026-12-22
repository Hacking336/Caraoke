import { requireUser } from "@/lib/auth";
import { all, get, run, transaction } from "@/lib/db";
import { ApiError, handleError, json, num, readJson } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getActiveSessionForRoom, getActiveSessionForUser } from "@/lib/queue";
import { getUserRoomContext, type RoomRow } from "@/lib/player";
import { addDaysStr, manilaToday } from "@/lib/time";
import { getSettings } from "@/lib/settings";

export async function GET() {
  try {
    const user = await requireUser();
    const ctx = getUserRoomContext(user.id);
    const today = manilaToday();
    const settings = getSettings();

    let sessionInfo: null | { id: number; started_at: string; planned_end_at: string | null; guest_count: number; reservation_id: number | null; current_title: string | null; queue_count: number } = null;
    if (ctx.session) {
      const current = get<{ title: string }>(
        `SELECT s.title FROM song_queue q JOIN songs s ON s.id = q.song_id WHERE q.session_id = ? AND q.status = 'playing' LIMIT 1`,
        ctx.session.id
      );
      const queueCount = get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE session_id = ? AND status = 'pending'", ctx.session.id)?.c ?? 0;
      sessionInfo = {
        id: ctx.session.id,
        started_at: ctx.session.started_at,
        planned_end_at: ctx.session.planned_end_at,
        guest_count: ctx.session.guest_count,
        reservation_id: ctx.session.reservation_id,
        current_title: current?.title ?? null,
        queue_count: queueCount,
      };
    }

    const availableRooms = ctx.session
      ? []
      : all<RoomRow>(
          `SELECT r.id, r.name, r.capacity, r.hourly_rate, r.status, r.is_active, r.description
           FROM rooms r WHERE r.is_active = 1 AND r.status = 'available'
             AND NOT EXISTS (SELECT 1 FROM karaoke_sessions ks WHERE ks.room_id = r.id AND ks.status = 'active')
           ORDER BY r.hourly_rate ASC, r.name ASC`
        );

    const myReservations = all<{
      id: number; room_id: number; room_name: string; date: string; start_time: string; end_time: string; guests: number; status: string; payment_status: string; notes: string | null; created_at: string;
    }>(
      `SELECT r.id, r.room_id, rm.name AS room_name, r.date, r.start_time, r.end_time, r.guests, r.status, r.payment_status, r.notes, r.created_at
       FROM reservations r JOIN rooms rm ON rm.id = r.room_id
       WHERE r.customer_id = ? ORDER BY r.date DESC, r.start_time DESC LIMIT 30`,
      user.id
    );

    const bookableRooms = all<RoomRow>(
      "SELECT id, name, capacity, hourly_rate, status, is_active, description FROM rooms WHERE is_active = 1 AND status != 'maintenance' ORDER BY name ASC"
    );

    const profile = get<{ phone: string | null; tier: string | null }>("SELECT phone, tier FROM customer_profiles WHERE user_id = ?", user.id);

    return json({
      today,
      context: {
        state: ctx.state,
        room: ctx.room,
        reservation: ctx.reservation,
        session: sessionInfo,
      },
      availableRooms,
      bookableRooms,
      myReservations,
      profile: profile ?? null,
      canStartWalkIn: !ctx.session,
      policies: {
        reservation_min_hours: Number(settings.reservation_min_hours) || 1,
        reservation_max_advance_days: Number(settings.reservation_max_advance_days) || 14,
        reservation_requires_approval: settings.reservation_requires_approval === "true",
        reservation_cancel_hours: Number(settings.reservation_cancel_hours) || 2,
        max_advance_date: addDaysStr(today, Number(settings.reservation_max_advance_days) || 14),
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    if (body.action !== "start_session") throw new ApiError(400, "Unknown room action.");
    const roomId = num(body.roomId, 0);
    const existing = getActiveSessionForUser(user.id);
    if (existing) throw new ApiError(409, "You already have an active room session.");
    const room = get<RoomRow>("SELECT id, name, capacity, hourly_rate, status, is_active, description FROM rooms WHERE id = ?", roomId);
    if (!room || !room.is_active) throw new ApiError(404, "Room not found.");
    if (room.status === "maintenance") throw new ApiError(409, "This room is under maintenance.");
    if (room.status === "reserved") throw new ApiError(409, "This room is reserved for a customer. Please choose another available room.");
    if (room.status !== "available" || getActiveSessionForRoom(roomId)) {
      throw new ApiError(409, "This room is already occupied. Please choose another available room.");
    }
    const guests = Math.min(Math.max(1, Math.round(num(body.guests, 1))), room.capacity);
    const now = new Date();
    let sessionId = 0;
    transaction(() => {
      const res = run(
        "INSERT INTO karaoke_sessions (room_id, customer_id, guest_count, started_at, status) VALUES (?, ?, ?, ?, 'active')",
        roomId, user.id, guests, now.toISOString()
      );
      sessionId = res.lastId;
      run("UPDATE rooms SET status = 'occupied' WHERE id = ?", roomId);
    });
    logActivity({ type: "check_in", message: `Customer checked in: ${user.name} · ${room.name} (walk-in)`, roomId, userId: user.id });
    return json({
      ok: true,
      sessionId,
      message: `Session started in ${room.name}. You can now add songs to your queue.`,
    });
  } catch (err) {
    return handleError(err);
  }
}
