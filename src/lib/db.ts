import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { SCHEMA_SQL } from "./schema";
import { seedDatabase } from "./seed";

function cleanupDemoSongs(db: DatabaseSync): void {
  // Remove songs identified as demo or seed data from existing databases.
  // Only removes songs marked is_demo = 1 or with known seed audio_source values.
  const demoSongIds = db.prepare(
    "SELECT id FROM songs WHERE is_demo = 1 OR audio_source IN ('Original demo recording (Caraoke)', 'Awaiting licensed karaoke audio')"
  ).all() as { id: number }[];
  if (demoSongIds.length === 0) return;
  const ids = demoSongIds.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(",");
  db.exec("BEGIN");
  try {
    db.prepare(`DELETE FROM play_history WHERE song_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM song_queue WHERE song_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM favorites WHERE song_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM playlist_songs WHERE song_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM song_lyrics WHERE song_id IN (${placeholders})`).run(...ids);
    db.prepare(`DELETE FROM songs WHERE id IN (${placeholders})`).run(...ids);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

const globalStore = globalThis as unknown as { __caraokeDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (!globalStore.__caraokeDb) {
    const dir = path.join(process.cwd(), "data");
    fs.mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(path.join(dir, "caraoke.db"));
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec(SCHEMA_SQL);
    globalStore.__caraokeDb = db;
    cleanupDemoSongs(db);
    seedDatabase(db);
  }
  return globalStore.__caraokeDb;
}

type Row = Record<string, unknown>;

export function all<T = Row>(sql: string, ...params: unknown[]): T[] {
  const stmt = getDb().prepare(sql);
  return stmt.all(...(params as SQLInputValue[])) as unknown as T[];
}

export function get<T = Row>(sql: string, ...params: unknown[]): T | undefined {
  const stmt = getDb().prepare(sql);
  return stmt.get(...(params as SQLInputValue[])) as unknown as T | undefined;
}

export function run(sql: string, ...params: unknown[]): { changes: number; lastId: number } {
  const stmt = getDb().prepare(sql);
  const res = stmt.run(...(params as SQLInputValue[]));
  return { changes: Number(res.changes), lastId: Number(res.lastInsertRowid) };
}

export function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export const SONG_COLUMNS =
  "s.id, s.title, s.artist, s.album, s.genre, s.language, s.duration_seconds, s.artwork_url, (s.artwork_blob IS NOT NULL) AS has_artwork, s.audio_url, s.guide_audio_url, s.audio_status, s.audio_source, s.lyrics_source, s.is_demo, s.is_active, s.created_at";
