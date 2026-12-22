import { get, all } from "./db";
import {
  effectivePlayback,
  getLyrics,
  getPendingQueue as getPendingQueueFromQueue,
  getPlayingEntry,
  getSong,
  type LyricsTiming,
  type QueueRow,
  type SongRow,
} from "./queue";

export type CurrentSong = {
  queueId: number;
  song: SongRow;
  lyrics: { provider: string; is_synced: number; timing: LyricsTiming } | null;
  playback: { state: string; position: number };
  startedAt: string | null;
  requestedBy: number;
  requestedByName: string;
};

export type PlayerQueueItem = {
  queueId: number;
  position: number;
  songId: number;
  requestedBy: number;
  requestedByName: string;
  createdAt: string;
  song: SongRow;
};

/** Get the current playing song for a user. */
export function getCurrentSong(userId: number): CurrentSong | null {
  const row: QueueRow | null = getPlayingEntry(userId);
  if (!row) return null;
  const song = getSong(row.song_id);
  if (!song) return null;
  const user = get<{ name: string }>("SELECT name FROM users WHERE id = ?", row.user_id);
  return {
    queueId: row.id,
    song,
    lyrics: getLyrics(song.id),
    playback: effectivePlayback(row, song.duration_seconds),
    startedAt: row.started_at,
    requestedBy: row.user_id,
    requestedByName: user?.name ?? "Customer",
  };
}

/** Build the player state for a user - completely user-based, no room context. */
export function buildPlayerState(userId: number) {
  const ctx = getPlayingEntry(userId);
  const serverNow = new Date().toISOString();

  if (!ctx) {
    return {
      serverNow,
      state: "stopped" as const,
      current: null as CurrentSong | null,
      queue: [] as PlayerQueueItem[],
    };
  }

  const current = getCurrentSong(userId);
  const queue: PlayerQueueItem[] = getPendingQueueFromQueue(userId).map((q, idx) => ({
    queueId: q.id,
    position: idx + 1,
    songId: q.song_id,
    requestedBy: q.requested_by,
    requestedByName: q.requested_by_name ?? "Customer",
    createdAt: q.created_at,
    song: q.song,
  }));

  return {
    serverNow,
    state: ctx.playback_state as "stopped" | "playing" | "paused",
    current,
    queue,
  };
}

/** Get pending queue for a user. */
export function getPendingQueue(userId: number): PlayerQueueItem[] {
  const rows = getPendingQueueFromQueue(userId);
  return rows.map((q, idx) => ({
    queueId: q.id,
    position: idx + 1,
    songId: q.song_id,
    requestedBy: q.requested_by,
    requestedByName: q.requested_by_name ?? "Customer",
    createdAt: q.created_at,
    song: q.song,
  }));
}