import { all, get, SONG_COLUMNS } from "./db";
import { ApiError } from "./http";
import type { SongRow } from "./queue";

export const GENRES = ["OPM", "Pop", "Rock", "Ballad", "R&B", "K-Pop", "Classic", "Love Songs", "Duets"];
export const LANGUAGES = ["Filipino", "English", "Korean", "Japanese", "Spanish", "Instrumental"];

export function parseArtwork(dataUrl: unknown): { blob: Uint8Array; mime: string } | null {
  if (typeof dataUrl !== "string" || !dataUrl) return null;
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new ApiError(400, "Artwork must be a PNG, JPG, WEBP or GIF image.");
  const mime = m[1] === "image/jpg" ? "image/jpeg" : m[1];
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 2_000_000) throw new ApiError(400, "Artwork image is too large. Use an image under 2 MB.");
  return { blob: new Uint8Array(buf), mime };
}

export function validateLyrics(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "Lyric timing data is not valid JSON.");
    }
  }
  if (typeof parsed !== "object" || parsed === null) throw new ApiError(400, "Lyric timing data must be an object with a lines array.");
  const lines = (parsed as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) throw new ApiError(400, "Lyric timing data needs a lines array.");
  if (lines.length > 400) throw new ApiError(400, "Too many lyric lines (max 400).");
  const cleanLines = lines.map((line, i) => {
    if (typeof line !== "object" || line === null) throw new ApiError(400, `Line ${i + 1} is invalid.`);
    const l = line as Record<string, unknown>;
    const start = Number(l.start);
    const end = Number(l.end);
    const text = typeof l.text === "string" ? l.text.trim() : "";
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      throw new ApiError(400, `Line ${i + 1} needs a valid start and end time (end must be greater than start).`);
    }
    if (!text) throw new ApiError(400, `Line ${i + 1} has no text.`);
    const out: { start: number; end: number; text: string; words?: { start: number; end: number; text: string }[] } = { start, end, text };
    if (Array.isArray(l.words)) {
      out.words = (l.words as Record<string, unknown>[]).map((w, wi) => {
        const ws = Number(w.start);
        const we = Number(w.end);
        const wt = typeof w.text === "string" ? w.text.trim() : "";
        if (!Number.isFinite(ws) || !Number.isFinite(we) || we <= ws || !wt) {
          throw new ApiError(400, `Word ${wi + 1} on line ${i + 1} is invalid.`);
        }
        return { start: ws, end: we, text: wt };
      });
    }
    return out;
  });
  return JSON.stringify({ lines: cleanLines });
}

export type SongAdminView = SongRow & {
  lyricLines: number;
  lyricProvider: string | null;
  lyricUpdatedAt: string | null;
  playCount: number;
  favoriteCount: number;
  queueCount: number;
};

export async function listAdminSongs(filters: { q?: string | null; genre?: string | null; language?: string | null; status?: string | null }): Promise<SongAdminView[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.q) {
    where.push("(s.title ILIKE ? OR s.artist ILIKE ? OR s.album ILIKE ?)");
    const like = `%${filters.q}%`;
    params.push(like, like, like);
  }
  if (filters.genre && filters.genre !== "All") {
    where.push("s.genre = ?");
    params.push(filters.genre);
  }
  if (filters.language && filters.language !== "All") {
    where.push("s.language = ?");
    params.push(filters.language);
  }
  if (!filters.status || filters.status === "active") where.push("s.is_active = 1");
  else if (filters.status === "inactive") where.push("s.is_active = 0");

  const rows = await all<SongRow>(
    `SELECT ${SONG_COLUMNS} FROM songs s ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY s.created_at DESC, s.id DESC`,
    ...params
  );
  return Promise.all(
    rows.map(async (song) => {
      const lyric = await get<{ provider: string; timing_json: string; updated_at: string }>(
        "SELECT provider, timing_json, updated_at FROM song_lyrics WHERE song_id = ? ORDER BY id DESC LIMIT 1",
        song.id
      );
      let lyricLines = 0;
      if (lyric) {
        try {
          lyricLines = JSON.parse(lyric.timing_json).lines?.length ?? 0;
        } catch {
          lyricLines = 0;
        }
      }
      const [playCount, favoriteCount, queueCount] = await Promise.all([
        get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history WHERE song_id = ?", song.id),
        get<{ c: number }>("SELECT COUNT(*) AS c FROM favorites WHERE song_id = ?", song.id),
        get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE song_id = ? AND status IN ('pending','playing')", song.id),
      ]);
      return {
        ...song,
        lyricLines,
        lyricProvider: lyric?.provider ?? null,
        lyricUpdatedAt: lyric?.updated_at ?? null,
        playCount: Number(playCount?.c ?? 0),
        favoriteCount: Number(favoriteCount?.c ?? 0),
        queueCount: Number(queueCount?.c ?? 0),
      };
    })
  );
}
