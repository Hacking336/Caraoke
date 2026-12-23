import { all, get, insertReturningId, run, SONG_COLUMNS } from "./db";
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
  user_id: number;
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

export type QueueStats = {
  pending: number;
  playing: number;
  completed: number;
  skipped: number;
  removed: number;
};

/** Get the active queue entry for a user - the currently playing song. */
export async function getPlayingEntry(userId: number): Promise<QueueRow | null> {
  return (
    (await get<QueueRow>(
      "SELECT * FROM song_queue WHERE user_id = ? AND status = 'playing' ORDER BY id DESC LIMIT 1",
      userId
    )) ?? null
  );
}

/** Get all pending entries for a user's queue. */
export async function getPendingEntries(userId: number): Promise<(QueueRow & { requested_by_name: string })[]> {
  return all<QueueRow & { requested_by_name: string }>(
    `SELECT q.*, u.name AS requested_by_name
     FROM song_queue q JOIN users u ON u.id = q.requested_by
     WHERE q.user_id = ? AND q.status = 'pending'
     ORDER BY q.position ASC, q.id ASC`,
    userId
  );
}

/** Get the full pending queue for a user. */
export async function getPendingQueue(userId: number): Promise<(QueueRow & { requested_by_name: string; song: SongRow })[]> {
  const rows = await getPendingEntries(userId);
  const out: (QueueRow & { requested_by_name: string; song: SongRow })[] = [];
  for (const row of rows) {
    const song = await getSong(row.song_id);
    if (song) out.push({ ...row, requested_by_name: row.requested_by_name, song });
  }
  return out;
}

/** Normalize positions in a user's pending queue. */
export async function normalizePending(userId: number): Promise<void> {
  const pending = await all<{ id: number }>(
    "SELECT id FROM song_queue WHERE user_id = ? AND status = 'pending' ORDER BY position ASC, id ASC",
    userId
  );
  for (let i = 0; i < pending.length; i++) {
    await run("UPDATE song_queue SET position = ? WHERE id = ?", i + 1, pending[i].id);
  }
}

/** Queue a song for a user. Returns { entryId, position, startedPlaying, song } */
export async function enqueueSong(input: {
  userId: number;
  songId: number;
  isDemo?: boolean;
}): Promise<{ entryId: number; position: number; startedPlaying: boolean; song: SongRow }> {
  const song = await getSong(input.songId);
  if (!song || !song.is_active) throw new ApiError(404, "This song is not available in the library.");

  const duplicate = await get<{ id: number }>(
    "SELECT id FROM song_queue WHERE user_id = ? AND song_id = ? AND status IN ('pending','playing') LIMIT 1",
    input.userId,
    input.songId
  );
  if (duplicate) throw new ApiError(409, `"${song.title}" is already in your queue.`);

  const now = new Date().toISOString();

  // If no song is currently playing for this user, start this one
  const current = await getPlayingEntry(input.userId);
  if (!current) {
    const entryId = await insertReturningId(
      `INSERT INTO song_queue (user_id, song_id, requested_by, position, status, created_at, started_at, playback_position, playback_state, playback_updated_at)
       VALUES (?, ?, ?, 0, 'playing', ?, ?, 0, 'stopped', ?)`,
      input.userId,
      input.songId,
      input.userId,
      now,
      now,
      now
    );
    await logActivity({
      type: "song_added",
      message: `${song.title} by ${song.artist} started playing first`,
      userId: input.userId,
      isDemo: input.isDemo,
    });
    return { entryId, position: 0, startedPlaying: true, song };
  }

  // Otherwise, add to pending queue
  const maxRow = await get<{ m: number | null }>(
    "SELECT MAX(position) AS m FROM song_queue WHERE user_id = ? AND status = 'pending'",
    input.userId
  );
  const position = Number(maxRow?.m ?? 0) + 1;
  const entryId = await insertReturningId(
    `INSERT INTO song_queue (user_id, song_id, requested_by, position, status, created_at, playback_state)
     VALUES (?, ?, ?, ?, 'pending', ?, 'stopped')`,
    input.userId,
    input.songId,
    input.userId,
    position,
    now
  );
  await logActivity({
    type: "song_added",
    message: `${song.title} by ${song.artist} added to queue`,
    userId: input.userId,
    isDemo: input.isDemo,
  });
  return { entryId, position, startedPlaying: false, song };
}

/** Ends the current playing entry and moves the next pending song to "playing". */
export async function promoteNext(userId: number): Promise<QueueRow | null> {
  const next = await get<QueueRow>(
    "SELECT * FROM song_queue WHERE user_id = ? AND status = 'pending' ORDER BY position ASC, id ASC LIMIT 1",
    userId
  );
  if (!next) return null;
  const now = new Date().toISOString();
  await run(
    `UPDATE song_queue SET status = 'playing', position = 0, started_at = ?, playback_position = 0, playback_state = 'stopped', playback_updated_at = ? WHERE id = ?`,
    now,
    now,
    next.id
  );
  await normalizePending(userId);
  return (await get<QueueRow>("SELECT * FROM song_queue WHERE id = ?", next.id)) ?? null;
}

/** Ends the current playing entry (completed or skipped) and advances queue. */
export async function finishCurrent(
  userId: number,
  outcome: "completed" | "skipped",
  opts: { playedSeconds?: number; actorId?: number | null; reason?: string } = {}
): Promise<{ finishedQueueId: number; finishedSong: SongRow; next: QueueRow | null } | null> {
  const current = await getPlayingEntry(userId);
  if (!current) return null;
  const song = await getSong(current.song_id);
  if (!song) return null;
  const now = new Date().toISOString();
  const playedSeconds = Math.max(0, Math.round(opts.playedSeconds ?? 0));

  await run(
    "UPDATE song_queue SET status = ?, ended_at = ?, playback_state = 'stopped', playback_position = ?, playback_updated_at = ? WHERE id = ?",
    outcome === "completed" ? "completed" : "skipped",
    now,
    playedSeconds,
    now,
    current.id
  );

  if (outcome === "completed") {
    await run(
      "INSERT INTO play_history (user_id, song_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, ?)",
      current.user_id,
      song.id,
      now,
      playedSeconds,
      song.is_demo
    );
    await logActivity({
      type: "song_played",
      message: `${song.title} by ${song.artist} finished playing`,
      userId: current.user_id,
    });
  } else {
    await logActivity({
      type: "song_skipped",
      message: `${song.title} was skipped${opts.reason ? ` (${opts.reason})` : ""}`,
      userId: opts.actorId ?? current.user_id,
    });
  }

  let next: QueueRow | null = null;
  if (userId) {
    next = await promoteNext(userId);
  }
  return { finishedQueueId: current.id, finishedSong: song, next };
}

/** Get a song by ID. */
export async function getSong(songId: number): Promise<SongRow | undefined> {
  return get<SongRow>(`SELECT ${SONG_COLUMNS} FROM songs s WHERE s.id = ?`, songId);
}

/** Get lyrics for a song. */
export async function getLyrics(songId: number): Promise<{ provider: string; is_synced: number; timing: LyricsTiming } | null> {
  const row = await get<{ provider: string; is_synced: number; timing_json: string }>(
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

/** Get playback effective position from stored state. */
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

/** Get queue stats for a user. */
export async function getQueueStats(userId: number): Promise<QueueStats> {
  const rows = await all<{ status: string; c: number }>(
    "SELECT status, COUNT(*) AS c FROM song_queue WHERE user_id = ? GROUP BY status",
    userId
  );
  const stats = { pending: 0, playing: 0, completed: 0, skipped: 0, removed: 0 };
  rows.forEach((r) => {
    if (r.status in stats) stats[r.status as keyof typeof stats] = Number(r.c);
  });
  return stats;
}
