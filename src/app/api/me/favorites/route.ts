import { requireUser } from "@/lib/auth";
import { all, get, run, SONG_COLUMNS } from "@/lib/db";
import { ApiError, handleError, json, num, readJson } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const songs = await all<Record<string, unknown>>(
      `SELECT ${SONG_COLUMNS}, 1 AS is_favorite,
              (SELECT COUNT(*) FROM play_history ph WHERE ph.song_id = s.id) AS play_count,
              EXISTS(SELECT 1 FROM song_lyrics sl WHERE sl.song_id = s.id) AS has_lyrics
       FROM favorites f JOIN songs s ON s.id = f.song_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC`,
      user.id
    );
    return json({ songs });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(req);
    const songId = num(body.songId, 0);
    const song = await get<{ id: number; title: string; is_active: number }>("SELECT id, title, is_active FROM songs WHERE id = ?", songId);
    if (!song) throw new ApiError(404, "Song not found.");
    const existing = await get<{ song_id: number }>("SELECT song_id FROM favorites WHERE user_id = ? AND song_id = ?", user.id, songId);
    let favorite: boolean;
    if (body.favorite === false || existing) {
      await run("DELETE FROM favorites WHERE user_id = ? AND song_id = ?", user.id, songId);
      favorite = false;
    } else {
      if (!song.is_active) throw new ApiError(409, "This song is no longer in the active library.");
      await run("INSERT INTO favorites (user_id, song_id, created_at) VALUES (?, ?, ?)", user.id, songId, new Date().toISOString());
      favorite = true;
    }
    return json({ ok: true, favorite, message: favorite ? `"${song.title}" added to favorites.` : `"${song.title}" removed from favorites.` });
  } catch (err) {
    return handleError(err);
  }
}
