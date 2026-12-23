import { all, SONG_COLUMNS } from "./db";

export async function getPlaylistsWithSongs(userId: number) {
  const playlists = await all<{ id: number; name: string; created_at: string; updated_at: string }>(
    "SELECT id, name, created_at, updated_at FROM playlists WHERE user_id = ? ORDER BY updated_at DESC, id DESC",
    userId
  );
  return Promise.all(
    playlists.map(async (pl) => {
      const songs = await all<Record<string, unknown>>(
        `SELECT ps.id AS playlist_song_id, ps.position, ps.added_at, ${SONG_COLUMNS},
                (SELECT COUNT(*) FROM favorites f WHERE f.song_id = s.id AND f.user_id = ?) AS is_favorite
         FROM playlist_songs ps JOIN songs s ON s.id = ps.song_id
         WHERE ps.playlist_id = ? ORDER BY ps.position ASC, ps.id ASC`,
        userId,
        pl.id
      );
      return {
        ...pl,
        songs,
        totalDuration: songs.reduce((sum, s) => sum + (Number(s.duration_seconds) || 0), 0),
      };
    })
  );
}
