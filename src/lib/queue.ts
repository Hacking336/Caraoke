import { all, get, run, SONG_COLUMNS } from "./db";
import { ApiError } from "./http";
import { logActivity } from "./activity";

export type SongRow = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  genre: string;
  language: string;
  duration_seconds: number;
  artwork_url: string | null;
  has_artwork: number;
  audio_url: string | null;
  guide_audio_url: string | null;
  audio_status: "demo" | "licensed" | "unavailable";
  audio_source: string | null;
  lyrics_source: string | null;
  is_demo: number;
  is_active: number;
  created_at: string;
};

export type QueueRow = {
  id: number;
  session_id: number;
  room_id: number;
  song_id: number;
  requested_by: number;
  position: number;
  status: "pending" | "playing" | "completed" | "skipped" | "removed";
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  playback_position: number;
  playback_state: "stopped" | "playing" | "paused";
  playback_updated_at: string | null;
};

export type LyricsLine = {
  start: number;
  end: number;
  text: string;
  words?: { start: number; end: number; text: string }[];
};

export type LyricsTiming = { lines: LyricsLine[] };

export type SessionRow = {
  id: number;
  room_id: number;
  customer_id: number;
  reservation_id: number | null;
  guest_count: number;
  started_at: string;
  ended_at: string | null;
  planned_end_at: string | null;
  status: "active" | "completed";
  is_demo: number;
};

export function getActiveSessionForRoom(roomId: number): SessionRow | undefined {
  return get<SessionRow>("SELECT * FROM karaoke_sessions WHERE room_id = ? AND status = 'active'", roomId);
}

export function getActiveSessionForUser(userId: number): SessionRow | undefined {
  return get<SessionRow>("SELECT * FROM karaoke_sessions WHERE customer_id = ? AND status = 'active'", userId);
}

export function getSong(songId: number): SongRow | undefined {
  return get<SongRow>(`SELECT ${SONG_COLUMNS} FROM songs s WHERE s.id = ?`, songId);
}

export function getLyrics(songId: number): { provider: string; is_synced: number; timing: LyricsTiming } | null {
  const row = get<{ provider: string; is_synced: number; timing_json: string }>(
    "SELECT provider, is_synced, timing_json FROM song_lyrics WHERE song_id = ? ORDER BY id DESC LIMIT 1",
    songId
  );
  if (!row) return null;
  try {
    return { provider: row.provider, is_synced: row.is_synced, timing: JSON.parse(row.timing_json) };
  } catch {
    return null;
  }
}

/** Playback position from the stored server-side player state. */
export function effectivePlayback(
  row: Pick<QueueRow, "playback_position" | "playback_state" | "playback_updated_at">,
  durationSeconds: number
): { position: number; state: string } {
  let pos = Number(row.playback_position) || 0;
  if (row.playback_state === "playing" && row.playback_updated_at) {
    const elapsed = (Date.now() - new Date(row.playback_updated_at).getTime()) / 1000;
    pos += Math.max(0, elapsed);
  }
  pos = Math.max(0, Math.min(pos, durationSeconds || 0));
  return { position: Math.round(pos * 10) / 10, state: row.playback_state };
}

export function getPlayingEntry(sessionId: number): QueueRow | null {
  return (
    get<QueueRow>("SELECT * FROM song_queue WHERE session_id = ? AND status = 'playing' ORDER BY id DESC LIMIT 1", sessionId) ??
    null
  );
}

export function getPendingEntries(sessionId: number): (QueueRow & { requested_by_name: string })[] {
  return all<QueueRow & { requested_by_name: string }>(
    `SELECT q.*, u.name AS requested_by_name
     FROM song_queue q JOIN users u ON u.id = q.requested_by
     WHERE q.session_id = ? AND q.status = 'pending'
     ORDER BY q.position ASC, q.id ASC`,
    sessionId
  );
}

export function getPendingQueue(sessionId: number): (QueueRow & { requested_by_name: string; song: SongRow })[] {
  const rows = getPendingEntries(sessionId);
  return rows.map((row) => {
    const song = getSong(row.song_id);
    return { ...row, song: song as SongRow };
  });
}

export function normalizePending(sessionId: number): void {
  const pending = all<{ id: number }>(
    "SELECT id FROM song_queue WHERE session_id = ? AND status = 'pending' ORDER BY position ASC, id ASC",
    sessionId
  );
  pending.forEach((row, idx) => {
    run("UPDATE song_queue SET position = ? WHERE id = ?", idx + 1, row.id);
  });
}

export function enqueueSong(input: {
  session: SessionRow;
  userId: number;
  songId: number;
  isDemo?: boolean;
}): { entryId: number; position: number; startedPlaying: boolean; song: SongRow } {
  const song = getSong(input.songId);
  if (!song || !song.is_active) throw new ApiError(404, "This song is not available in the library.");

  const duplicate = get<{ id: number }>(
    "SELECT id FROM song_queue WHERE session_id = ? AND song_id = ? AND status IN ('pending','playing') LIMIT 1",
    input.session.id,
    input.songId
  );
  if (duplicate) throw new ApiError(409, `"${song.title}" is already in this room's queue.`);

  const current = getPlayingEntry(input.session.id);
  const now = new Date().toISOString();

  if (!current) {
    const res = run(
      `INSERT INTO song_queue (session_id, room_id, song_id, requested_by, position, status, created_at, started_at, playback_position, playback_state, playback_updated_at)
       VALUES (?, ?, ?, ?, 0, 'playing', ?, ?, 0, 'stopped', ?)`,
      input.session.id,
      input.session.room_id,
      song.id,
      input.userId,
      now,
      now,
      now
    );
    logActivity({
      type: "song_added",
      message: `${song.title} by ${song.artist} started playing first`,
      roomId: input.session.room_id,
      userId: input.userId,
      isDemo: input.isDemo,
    });
    return { entryId: res.lastId, position: 0, startedPlaying: true, song };
  }

  const maxRow = get<{ m: number | null }>(
    "SELECT MAX(position) AS m FROM song_queue WHERE session_id = ? AND status = 'pending'",
    input.session.id
  );
  const position = (maxRow?.m ?? 0) + 1;
  const res = run(
    `INSERT INTO song_queue (session_id, room_id, song_id, requested_by, position, status, created_at, playback_state)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, 'stopped')`,
    input.session.id,
    input.session.room_id,
    song.id,
    input.userId,
    position,
    now
  );
  logActivity({
    type: "song_added",
    message: `${song.title} by ${song.artist} added to queue`,
    roomId: input.session.room_id,
    userId: input.userId,
    isDemo: input.isDemo,
  });
  return { entryId: res.lastId, position, startedPlaying: false, song };
}

function promoteNext(sessionId: number): QueueRow | null {
  const next = get<QueueRow>(
    "SELECT * FROM song_queue WHERE session_id = ? AND status = 'pending' ORDER BY position ASC, id ASC LIMIT 1",
    sessionId
  );
  if (!next) return null;
  const now = new Date().toISOString();
  run(
    `UPDATE song_queue SET status = 'playing', position = 0, started_at = ?, playback_position = 0, playback_state = 'stopped', playback_updated_at = ? WHERE id = ?`,
    now,
    now,
    next.id
  );
  normalizePending(sessionId);
  return get<QueueRow>("SELECT * FROM song_queue WHERE id = ?", next.id) ?? null;
}

/** Ends the current playing entry and moves the next pending song to "playing". */
export function finishCurrent(
  sessionId: number,
  outcome: "completed" | "skipped",
  opts: { playedSeconds?: number; actorId?: number | null; reason?: string } = {}
): { finishedQueueId: number; finishedSong: SongRow; next: QueueRow | null } | null {
  const current = getPlayingEntry(sessionId);
  if (!current) return null;
  const song = getSong(current.song_id);
  if (!song) return null;
  const session = get<SessionRow>("SELECT * FROM karaoke_sessions WHERE id = ?", sessionId);
  const now = new Date().toISOString();
  const playedSeconds = Math.max(0, Math.round(opts.playedSeconds ?? 0));

  run(
    "UPDATE song_queue SET status = ?, ended_at = ?, playback_state = 'stopped', playback_position = ?, playback_updated_at = ? WHERE id = ?",
    outcome === "completed" ? "completed" : "skipped",
    now,
    playedSeconds,
    now,
    current.id
  );

  if (outcome === "completed") {
    run(
      "INSERT INTO play_history (user_id, song_id, room_id, session_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?)",
      current.requested_by,
      song.id,
      current.room_id,
      sessionId,
      now,
      playedSeconds,
      song.is_demo
    );
    logActivity({
      type: "song_played",
      message: `${song.title} by ${song.artist} finished playing`,
      roomId: current.room_id,
      userId: current.requested_by,
    });
  } else {
    logActivity({
      type: "song_skipped",
      message: `${song.title} was skipped${opts.reason ? ` (${opts.reason})` : ""}`,
      roomId: current.room_id,
      userId: opts.actorId ?? null,
    });
  }

  let next: QueueRow | null = null;
  if (session && session.status === "active") {
    next = promoteNext(sessionId);
  }
  return { finishedQueueId: current.id, finishedSong: song, next };
}
