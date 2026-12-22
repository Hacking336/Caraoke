import { requireAdmin } from "@/lib/auth";
import { all, get, run } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getActiveSessionForRoom } from "@/lib/queue";
import { checkoutSession, getRoom } from "@/lib/player";
import { getAdminRooms } from "@/lib/reports";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const roomId = Number(id);
    const room = getRoom(roomId);
    if (!room) throw new ApiError(404, "Room not found.");
    const history = all<{
      id: number; customer_name: string; guest_count: number; started_at: string; ended_at: string | null; status: string; payment_amount: number | null; payment_method: string | null;
    }>(
      `SELECT ks.id, u.name AS customer_name, ks.guest_count, ks.started_at, ks.ended_at, ks.status,
              (SELECT p.amount FROM payments p WHERE p.session_id = ks.id AND p.status = 'completed' ORDER BY p.id DESC LIMIT 1) AS payment_amount,
              (SELECT p.method FROM payments p WHERE p.session_id = ks.id AND p.status = 'completed' ORDER BY p.id DESC LIMIT 1) AS payment_method
       FROM karaoke_sessions ks JOIN users u ON u.id = ks.customer_id
       WHERE ks.room_id = ? ORDER BY ks.started_at DESC LIMIT 10`,
      roomId
    );
    const full = getAdminRooms().find((r) => r.id === roomId);
    return json({ room: full ?? room, history });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const admin = await requireAdmin();
    const { id } = await ctx.params;
    const roomId = Number(id);
    const room = getRoom(roomId);
    if (!room) throw new ApiError(404, "Room not found.");
    const body = await readJson(req);
    const session = getActiveSessionForRoom(roomId);

    if (body.action === "checkout") {
      if (!session) throw new ApiError(400, "This room has no active session to check out.");
      const amount = body.amount === undefined || body.amount === "" ? undefined : num(body.amount, 0);
      if (amount !== undefined && amount < 0) throw new ApiError(400, "Amount cannot be negative.");
      const result = checkoutSession({
        session,
        actorId: admin.id,
        method: str(body.method, 20) || "cash",
        amount,
        note: str(body.note, 120) || undefined,
      });
      return json({ ok: true, ...result, message: `Checked out. Payment of ₱${result.amount.toLocaleString("en-PH")} recorded.` });
    }

    // Field edits
    const updates: string[] = [];
    const params: unknown[] = [];

    if (body.name !== undefined) {
      const name = str(body.name, 60);
      if (name.length < 2) throw new ApiError(400, "Room name is required.");
      const dup = get<{ id: number }>("SELECT id FROM rooms WHERE lower(name) = lower(?) AND id != ?", name, roomId);
      if (dup) throw new ApiError(409, "A room with this name already exists.");
      updates.push("name = ?");
      params.push(name);
    }
    if (body.capacity !== undefined) {
      const capacity = Math.round(num(body.capacity, 0));
      if (capacity < 1 || capacity > 50) throw new ApiError(400, "Capacity must be between 1 and 50.");
      updates.push("capacity = ?");
      params.push(capacity);
    }
    if (body.hourly_rate !== undefined) {
      const rate = num(body.hourly_rate, 0);
      if (rate <= 0) throw new ApiError(400, "Hourly rate must be greater than zero.");
      updates.push("hourly_rate = ?");
      params.push(rate);
    }
    if (body.description !== undefined) {
      updates.push("description = ?");
      params.push(str(body.description, 200) || null);
    }
    if (body.is_active !== undefined) {
      const active = body.is_active ? 1 : 0;
      if (!active && session) throw new ApiError(409, "Check out the active session before deactivating this room.");
      updates.push("is_active = ?");
      params.push(active);
      if (!active) {
        updates.push("status = ?");
        params.push("maintenance");
      }
    }
    if (body.status !== undefined) {
      const status = str(body.status, 20);
      if (!["available", "reserved", "maintenance"].includes(status)) {
        throw new ApiError(400, "Room status can be set to available, reserved, or maintenance here. Occupied is set by check-in.");
      }
      if (session && status !== "maintenance") {
        throw new ApiError(409, "This room has an active session. Check out the customer first.");
      }
      if (session && status === "maintenance") {
        throw new ApiError(409, "Check out the active session before setting maintenance.");
      }
      updates.push("status = ?");
      params.push(status);
    }

    if (updates.length > 0) {
      params.push(roomId);
      run(`UPDATE rooms SET ${updates.join(", ")} WHERE id = ?`, ...params);
      if (body.status !== undefined) {
        logActivity({
          type: body.status === "maintenance" ? "maintenance" : "room_status",
          message: `${room.name} status set to ${body.status}`,
          roomId,
        });
      }
    }
    return json({ ok: true, room: getRoom(roomId) });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    await requireAdmin();
    const { id } = await ctx.params;
    const roomId = Number(id);
    const room = getRoom(roomId);
    if (!room) throw new ApiError(404, "Room not found.");
    const session = getActiveSessionForRoom(roomId);
    if (session) throw new ApiError(409, "Check out the active session before removing this room.");

    const history = get<{ c: number }>(
      "SELECT (SELECT COUNT(*) FROM karaoke_sessions WHERE room_id = ?) + (SELECT COUNT(*) FROM reservations WHERE room_id = ?) + (SELECT COUNT(*) FROM payments WHERE room_id = ?) AS c",
      roomId,
      roomId,
      roomId
    )?.c ?? 0;

    if (history > 0) {
      run("UPDATE rooms SET is_active = 0, status = 'maintenance' WHERE id = ?", roomId);
      logActivity({ type: "room_deactivated", message: `${room.name} deactivated (history kept)`, roomId });
      return json({ ok: true, deactivated: true, message: `${room.name} was deactivated. History is kept for reports.` });
    }
    run("UPDATE activity_logs SET room_id = NULL WHERE room_id = ?", roomId);
    run("UPDATE play_history SET room_id = NULL WHERE room_id = ?", roomId);
    run("DELETE FROM rooms WHERE id = ?", roomId);
    logActivity({ type: "room_deleted", message: `${room.name} removed`, roomId: null });
    return json({ ok: true, deactivated: false, message: `${room.name} removed.` });
  } catch (err) {
    return handleError(err);
  }
}
