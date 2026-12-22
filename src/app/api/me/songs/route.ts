import { requireUser } from "@/lib/auth";
import { all, get, SONG_COLUMNS } from "@/lib/db";
import { handleError, json, num } from "@/lib/http";

const SELECT_COLS = `${SONG_COLUMNS},
  (SELECT COUNT(*) FROM favorites f WHERE f.song_id = s.id AND f.user_id = ?) AS is_favorite,
  (SELECT COUNT(*) FROM play_history ph WHERE ph.song_id = s.id) AS play_count,
  EXISTS(SELECT 1 FROM song_lyrics sl WHERE sl.song_id = s.id) AS has_lyrics`;

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim();
    const genre = url.searchParams.get("genre") || "All";
    const language = url.searchParams.get("language") || "All";
    const sort = url.searchParams.get("sort") || "title";
    const limit = Math.min(Math.max(num(url.searchParams.get("limit"), 100), 1), 200);

    const where: string[] = ["s.is_active = 1"];
    const params: unknown[] = [user.id];
    if (q) {
      where.push("(s.title LIKE ? OR s.artist LIKE ? OR s.album LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (genre !== "All") {
      where.push("s.genre = ?");
      params.push(genre);
    }
    if (language !== "All") {
      where.push("s.language = ?");
      params.push(language);
    }
    const orderBy =
      sort === "popular"
        ? "play_count DESC, s.is_demo DESC, s.title ASC"
        : sort === "newest"
          ? "s.created_at DESC, s.id DESC"
          : "s.title ASC";
    params.push(limit);

    const songs = all<Record<string, unknown>>(
      `SELECT ${SELECT_COLS} FROM songs s WHERE ${where.join(" AND ")} ORDER BY ${orderBy} LIMIT ?`,
      ...params
    );

    const popular = all<Record<string, unknown>>(
      `SELECT ${SELECT_COLS} FROM songs s WHERE s.is_active = 1 ORDER BY play_count DESC, s.is_demo DESC, s.title ASC LIMIT 6`,
      user.id
    );
    const recent = all<Record<string, unknown>>(
      `SELECT ${SELECT_COLS} FROM songs s WHERE s.is_active = 1 ORDER BY s.created_at DESC, s.id DESC LIMIT 6`,
      user.id
    );

    // Recommended: based on the genres this customer sings most, else playable demo tracks.
    const topGenreRow = get<{ genre: string }>(
      `SELECT s.genre AS genre, COUNT(*) AS c
       FROM (SELECT song_id FROM favorites WHERE user_id = ? UNION ALL SELECT song_id FROM play_history WHERE user_id = ?) x
       JOIN songs s ON s.id = x.song_id GROUP BY s.genre ORDER BY c DESC, MAX(s.created_at) DESC LIMIT 1`,
      user.id,
      user.id
    );
    let recommended: Record<string, unknown>[] = [];
    if (topGenreRow) {
      recommended = all<Record<string, unknown>>(
        `SELECT ${SELECT_COLS} FROM songs s WHERE s.is_active = 1 AND s.genre = ? ORDER BY s.is_demo DESC, play_count DESC LIMIT 6`,
        user.id,
        topGenreRow.genre
      );
    }
    if (recommended.length < 3) {
      recommended = all<Record<string, unknown>>(
        `SELECT ${SELECT_COLS} FROM songs s WHERE s.is_active = 1 AND s.audio_status != 'unavailable' ORDER BY play_count DESC LIMIT 6`,
        user.id
      );
    }

    const genres = all<{ genre: string }>("SELECT DISTINCT genre FROM songs WHERE is_active = 1 ORDER BY genre ASC").map((r) => r.genre);
    const languages = all<{ language: string }>("SELECT DISTINCT language FROM songs WHERE is_active = 1 ORDER BY language ASC").map((r) => r.language);

    return json({
      songs,
      popular,
      recent,
      recommended,
      genres,
      languages,
      recommendedGenre: topGenreRow?.genre ?? "Popular picks",
    });
  } catch (err) {
    return handleError(err);
  }
}
