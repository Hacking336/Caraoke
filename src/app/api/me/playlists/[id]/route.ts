import { requireUser } from "@/lib/auth";
import { get, run, transaction } from "@/lib/db";
import { ApiError, handleError, json, num, readJson, str } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const playlistId = Number(id);
    const playlist = get<{ id: number; user_id: number; name: string }>("SELECT id, user_id, name FROM playlists WHERE id = ?", playlistId);
    if (!playlist || playlist.user_id !== user.id) throw new ApiError(404, "Playlist not found.");
    const body = await readJson(req);
    const action = str(body.action, 30);
    const now = new Date().toISOString();

    if (action === "rename") {
      const name = str(body.name, 60);
      if (!name) throw new ApiError(400, "Playlist name is required.");
      const dup = get<{ id: number }>("SELECT id FROM playlists WHERE user_id = ? AND lower(name) = lower(?) AND id != ?", user.id, name, playlistId);
      if (dup) throw new ApiError(409, "You already have a playlist with this name.");
      run("UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?", name, now, playlistId);
      return json({ ok: true, message: "Playlist renamed." });
    }
    if (action === "add_song") {
      const songId = num(body.songId, 0);
      const song = get<{ id: number; title: string; is_active: number }>("SELECT id, title, is_active FROM songs WHERE id = ?", songId);
      if (!song || !song.is_active) throw new ApiError(404, "Song not found in the active library.");
      const dup = get<{ id: number }>("SELECT id FROM playlist_songs WHERE playlist_id = ? AND song_id = ?", playlistId, songId);
      if (dup) throw new ApiError(409, `"${song.title}" is already in this playlist.`);
      const max = get<{ m: number | null }>("SELECT MAX(position) AS m FROM playlist_songs WHERE playlist_id = ?", playlistId)?.m ?? 0;
      run("INSERT INTO playlist_songs (playlist_id, song_id, position, added_at) VALUES (?, ?, ?, ?)", playlistId, songId, max + 1, now);
      run("UPDATE playlists SET updated_at = ? WHERE id = ?", now, playlistId);
      return json({ ok: true, message: `"${song.title}" added to "${playlist.name}".` });
    }
    if (action === "remove_song") {
      const songId = num(body.songId, 0);
      const existing = get<{ id: number }>("SELECT id FROM playlist_songs WHERE playlist_id = ? AND song_id = ?", playlistId, songId);
      if (!existing) throw new ApiError(404, "Song is not in this playlist.");
      transaction(() => {
        run("DELETE FROM playlist_songs WHERE playlist_id = ? AND song_id = ?", playlistId, songId);
        const remaining = get<{ id: number }[]>("SELECT id FROM playlist_songs WHERE playlist_id = ? ORDER BY position ASC, id ASC", playlistId) ?? [];
        remaining.forEach((row, i) => run("UPDATE playlist_songs SET position = ? WHERE id = ?", i + 1, row.id));
        run("UPDATE playlists SET updated_at = ? WHERE id = ?", now, playlistId);
      });
      return json({ ok: true, message: "Song removed from playlist." });
    }
    throw new ApiError(400, "Unknown playlist action.");
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const playlistId = Number(id);
    const playlist = get<{ id: number; user_id: number; name: string }>("SELECT id, user_id, name FROM playlists WHERE id = ?", playlistId);
    if (!playlist || playlist.user_id !== user.id) throw new ApiError(404, "Playlist not found.");
    run("DELETE FROM playlists WHERE id = ?", playlistId);
    return json({ ok: true, message: `Playlist "${playlist.name}" deleted.` });
  } catch (err) {
    return handleError(err);
  }
}
