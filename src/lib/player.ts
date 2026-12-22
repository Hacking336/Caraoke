import { get, run } from "./db";
import {
  effectivePlayback,
  getActiveSessionForUser,
  getLyrics,
  getPendingQueue,
  getPlayingEntry,
  getSong,
  type LyricsTiming,
  type QueueRow,
  type SessionRow,
  type SongRow,
} from "./queue";
import { logActivity } from "./activity";

export type RoomRow = {
  id: number;
  name: string;
  capacity: number;
  hourly_rate: number;
  status: "available" | "occupied" | "reserved" | "maintenance";
  is_active: number;
  description: string | null;
};

export type ReservationRow = {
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
};

export function getRoom(roomId: number): RoomRow | undefined {
  return get<RoomRow>("SELECT id, name, capacity, hourly_rate, status, is_active, description FROM rooms WHERE id = ?", roomId);
}

export type RoomContext =
  | { state: "active"; session: SessionRow; room: RoomRow; reservation: ReservationRow | null }
  | { state: "reserved"; session: null; room: RoomRow; reservation: ReservationRow }
  | { state: "none"; session: null; room: null; reservation: null };

/**
 * Finds the room context for a customer:
 * 1) an active karaoke session, 2) an approved reservation for today, 3) none.
 */
export function getUserRoomContext(userId: number, today?: string): RoomContext {
  const date = today ?? new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const session = getActiveSessionForUser(userId);
  if (session) {
    const room = getRoom(session.room_id);
    if (room) {
      const reservation = session.reservation_id
        ? get<ReservationRow>("SELECT * FROM reservations WHERE id = ?", session.reservation_id) ?? null
        : null;
      return { state: "active", session, room, reservation };
    }
  }
  const reservation = get<ReservationRow>(
    "SELECT * FROM reservations WHERE customer_id = ? AND date = ? AND status = 'approved' ORDER BY start_time ASC LIMIT 1",
    userId,
    date
  );
  if (reservation) {
    const room = getRoom(reservation.room_id);
    if (room) return { state: "reserved", session: null, room, reservation };
  }
  return { state: "none", session: null, room: null, reservation: null };
}

export type CurrentSong = {
  queueId: number;
  song: SongRow;
  lyrics: { provider: string; is_synced: number; timing: LyricsTiming } | null;
  playback: { state: string; position: number };
  startedAt: string | null;
  requestedBy: number;
  requestedByName: string;
};

export function getCurrentSong(sessionId: number): CurrentSong | null {
  const row: QueueRow | null = getPlayingEntry(sessionId);
  if (!row) return null;
  const song = getSong(row.song_id);
  if (!song) return null;
  const user = get<{ name: string }>("SELECT name FROM users WHERE id = ?", row.requested_by);
  return {
    queueId: row.id,
    song,
    lyrics: getLyrics(song.id),
    playback: effectivePlayback(row, song.duration_seconds),
    startedAt: row.started_at,
    requestedBy: row.requested_by,
    requestedByName: user?.name ?? "Customer",
  };
}

export function buildPlayerState(userId: number) {
  const ctx = getUserRoomContext(userId);
  const serverNow = new Date().toISOString();
  if (!ctx.session || !ctx.room) {
    return {
      serverNow,
      state: ctx.state,
      room: ctx.room,
      reservation: ctx.reservation,
      session: ctx.session,
      current: null as CurrentSong | null,
      queue: [] as PlayerQueueItem[],
    };
  }
  const current = getCurrentSong(ctx.session.id);
  const queue: PlayerQueueItem[] = getPendingQueue(ctx.session.id).map((q, idx) => ({
    queueId: q.id,
    position: idx + 1,
    songId: q.song_id,
    requestedBy: q.requested_by,
    requestedByName: q.requested_by_name,
    createdAt: q.created_at,
    song: q.song,
  }));
  return {
    serverNow,
    state: "active" as const,
    room: ctx.room,
    reservation: ctx.reservation,
    session: ctx.session,
    current,
    queue,
  };
}

export type PlayerQueueItem = {
  queueId: number;
  position: number;
  songId: number;
  requestedBy: number;
  requestedByName: string;
  createdAt: string;
  song: SongRow;
};

/** Ends an active session, records the payment and frees the room. */
export function checkoutSession(input: {
  session: SessionRow;
  actorId: number | null;
  method?: string;
  amount?: number;
  note?: string;
}): { paymentId: number; amount: number; roomId: number } {
  const room = getRoom(input.session.room_id);
  if (!room) throw new Error("Room not found");
  const now = new Date();
  const endedAt = now.toISOString();
  const hours = Math.max(1, Math.ceil((now.getTime() - new Date(input.session.started_at).getTime()) / 3600000));
  const amount = typeof input.amount === "number" && input.amount >= 0 ? input.amount : hours * room.hourly_rate;
  const method = ["cash", "gcash", "maya", "card"].includes(input.method ?? "") ? (input.method as string) : "cash";

  // end any open playback cleanly
  const playing = getPlayingEntry(input.session.id);
  if (playing) {
    run(`UPDATE song_queue SET status = 'completed', ended_at = ?, playback_state = 'stopped', playback_updated_at = ? WHERE id = ?`, endedAt, endedAt, playing.id);
  }
  run("UPDATE song_queue SET status = 'removed', ended_at = ? WHERE session_id = ? AND status = 'pending'", endedAt, input.session.id);
  run("UPDATE karaoke_sessions SET status = 'completed', ended_at = ? WHERE id = ?", endedAt, input.session.id);

  let nextStatus: RoomRow["status"] = "available";
  const upcoming = get<{ id: number }>(
    "SELECT id FROM reservations WHERE room_id = ? AND date = ? AND status IN ('approved','checked_in') AND start_time >= ? LIMIT 1",
    room.id,
    new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10),
    new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16)
  );
  if (upcoming) nextStatus = "reserved";
  run("UPDATE rooms SET status = ? WHERE id = ? AND is_active = 1 AND status != 'maintenance'", nextStatus, room.id);

  const paymentRes = run(
    "INSERT INTO payments (session_id, customer_id, room_id, amount, method, status, note, paid_at, created_at) VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, ?)",
    input.session.id,
    input.session.customer_id,
    room.id,
    amount,
    method,
    input.note ?? `${hours}h session`,
    endedAt,
    endedAt
  );

  logActivity({
    type: "payment_received",
    message: `Payment received: ₱${amount.toLocaleString("en-PH")} (${method}) · ${room.name}`,
    roomId: room.id,
    userId: input.session.customer_id,
  });
  logActivity({
    type: "room_checked_out",
    message: `${room.name} checked out and marked ${nextStatus}`,
    roomId: room.id,
    userId: input.session.customer_id,
  });

  if (input.session.reservation_id) {
    run("UPDATE reservations SET status = 'completed', payment_status = 'paid' WHERE id = ?", input.session.reservation_id);
  }
  return { paymentId: paymentRes.lastId, amount, roomId: room.id };
}

