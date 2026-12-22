import { requireAdmin } from "@/lib/auth";
import { all, get } from "@/lib/db";
import { handleError, json } from "@/lib/http";
import { getPopularSongs, getRevenue } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { addDaysStr, manilaToday, manilaToUtc } from "@/lib/time";

export async function GET() {
  try {
    await requireAdmin();
    const today = manilaToday();
    const settings = getSettings();
    const openH = Number((settings.operating_open || "10:00").slice(0, 2)) + Number((settings.operating_open || "10:00").slice(3)) / 60;
    const closeH = Number((settings.operating_close || "02:00").slice(0, 2)) + Number((settings.operating_close || "02:00").slice(3)) / 60;
    let dailyHours = closeH - openH;
    if (dailyHours <= 0) dailyHours += 24;
    const days = 30;
    const startUtc = manilaToUtc(addDaysStr(today, -(days - 1)), "00:00").toISOString();

    const popular = getPopularSongs(10);
    const popular30 = all<{ song_id: number; plays: number }>(
      "SELECT song_id, COUNT(*) AS plays FROM play_history WHERE played_at >= ? GROUP BY song_id ORDER BY plays DESC LIMIT 10",
      startUtc
    );

    const customerActivity = all<{
      id: number; name: string; email: string; sessions: number; plays: number; spent: number; last_visit: string | null;
    }>(
      `SELECT u.id, u.name, u.email,
              (SELECT COUNT(*) FROM play_history ph WHERE ph.user_id = u.id AND ph.played_at >= ?) AS plays,
              (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.customer_id = u.id AND p.status = 'completed' AND p.paid_at >= ?) AS spent,
              (SELECT MAX(ph.played_at) FROM play_history ph WHERE ph.user_id = u.id) AS last_visit
       FROM users u WHERE u.role = 'customer'
       ORDER BY plays DESC, spent DESC LIMIT 8`,
      startUtc, startUtc
    );

    const totalRevenue = get<{ s: number | null }>("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'completed'")?.s ?? 0;
    const totalPlays = get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history")?.c ?? 0;
    const totalUsers = get<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'")?.c ?? 0;

    return json({
      generatedAt: new Date().toISOString(),
      revenue: {
        daily: getRevenue("daily"),
        weekly: getRevenue("weekly"),
        monthly: getRevenue("monthly"),
        yearly: getRevenue("yearly"),
      },
      utilizationDays: days,
      popular,
      popular30: popular30.map((p) => {
        const song = get<{ title: string; artist: string }>("SELECT title, artist FROM songs WHERE id = ?", p.song_id);
        return { ...p, title: song?.title ?? "Unknown", artist: song?.artist ?? "Unknown" };
      }),
      customerActivity,
      totals: { revenue: totalRevenue, users: totalUsers, plays: totalPlays },
    });
  } catch (err) {
    return handleError(err);
  }
}