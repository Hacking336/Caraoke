import { requireAdmin } from "@/lib/auth";
import { run, get } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";
import { logActivity } from "@/lib/activity";
import { getAdminRooms } from "@/lib/reports";
import { getSettings } from "@/lib/settings";

export async function GET() {
  try {
    await requireAdmin();
    const settings = getSettings();
    return json({
      rooms: getAdminRooms(),
      defaults: { default_hourly_rate: Number(settings.default_hourly_rate) || 600, max_room_capacity: Number(settings.max_room_capacity) || 14 },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
    const body = await readJson(req);
    const name = str(body.name, 60);
    const description = str(body.description, 200);
    const capacity = Math.round(num(body.capacity, 0));
    const rate = num(body.hourly_rate, 0);
    if (name.length < 2) throw new ApiError(400, "Room name is required.");
    if (capacity < 1 || capacity > 50) throw new ApiError(400, "Capacity must be between 1 and 50.");
    if (rate <= 0) throw new ApiError(400, "Hourly rate must be greater than zero.");
    const dup = get<{ id: number }>("SELECT id FROM rooms WHERE lower(name) = lower(?)", name);
    if (dup) throw new ApiError(409, "A room with this name already exists.");
    const res = run(
      "INSERT INTO rooms (name, capacity, hourly_rate, status, is_active, description, created_at) VALUES (?, ?, ?, 'available', 1, ?, ?)",
      name,
      capacity,
      rate,
      description || null,
      new Date().toISOString()
    );
    logActivity({ type: "room_created", message: `Room created: ${name}`, roomId: res.lastId });
    return json({ ok: true, id: res.lastId }, 201);
  } catch (err) {
    return handleError(err);
  }
}
