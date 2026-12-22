import { requireUser } from "@/lib/auth";
import { all, run } from "@/lib/db";
import { ApiError, handleError, json, readJson, str } from "@/lib/http";
import { getUserRoomContext } from "@/lib/player";

export async function GET() {
  try {
    const user = await requireUser();
    const ctx = getUserRoomContext(user.id);
    if (!ctx.room) return json({ room: null, messages: [] });
    const messages = all<{ id: number; message: string; created_at: string; user_id: number; user_name: string; role: string }>(
      `SELECT cm.id, cm.message, cm.created_at, cm.user_id, u.name AS user_name, u.role
       FROM chat_messages cm JOIN users u ON u.id = cm.user_id
       WHERE cm.room_id = ? ORDER BY cm.created_at DESC LIMIT 50`,
      ctx.room.id
    ).reverse();
    return json({ room: { id: ctx.room.id, name: ctx.room.name }, messages });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const ctx = getUserRoomContext(user.id);
    if (!ctx.room) throw new ApiError(409, "Join a room before using room chat.");
    const body = await readJson(req);
    const message = str(body.message, 300);
    if (!message) throw new ApiError(400, "Write a message first.");
    const res = run(
      "INSERT INTO chat_messages (room_id, user_id, message, created_at) VALUES (?, ?, ?, ?)",
      ctx.room.id,
      user.id,
      message,
      new Date().toISOString()
    );
    return json({ ok: true, id: res.lastId });
  } catch (err) {
    return handleError(err);
  }
}
