import { requireUser } from "@/lib/auth";
import { all, SONG_COLUMNS } from "@/lib/db";
import { handleError, json } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();
    const items = all<Record<string, unknown>>(
      `SELECT ph.id, ph.played_at, ph.duration_played, rm.name AS room_name,
              ${SONG_COLUMNS},
              (SELECT COUNT(*) FROM favorites f WHERE f.song_id = s.id AND f.user_id = ?) AS is_favorite
       FROM play_history ph JOIN songs s ON s.id = ph.song_id LEFT JOIN rooms rm ON rm.id = ph.room_id
       WHERE ph.user_id = ? ORDER BY ph.played_at DESC LIMIT 100`,
      user.id,
      user.id
    );
    const totals = all<{ total: number; seconds: number }>(
      "SELECT COUNT(*) AS total, COALESCE(SUM(duration_played), 0) AS seconds FROM play_history WHERE user_id = ?",
      user.id
    )[0];
    return json({ items, totals: totals ?? { total: 0, seconds: 0 } });
  } catch (err) {
    return handleError(err);
  }
}
