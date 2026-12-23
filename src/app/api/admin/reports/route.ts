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
    const settings = await getSettings();
    const openH = Number((settings.operating_open || "10:00").slice(0, 2)) + Number((settings.operating_open || "10:00").slice(3)) / 60;
    const closeH = Number((settings.operating_close || "02:00").slice(0, 2)) + Number((settings.operating_close || "02:00").slice(3)) / 60;
    let dailyHours = closeH - openH;
    if (dailyHours <= 0) dailyHours += 24;
    const days = 30;
    const startUtc = manilaToUtc(addDaysStr(today, -(days - 1)), "00:00").toISOString();

    const popular = await getPopularSongs(10);
    const popular30 = await all<{ song_id: number; plays: number }>(
      "SELECT song_id, COUNT(*) AS plays FROM play_history WHERE played_at >= ? GROUP BY song_id ORDER BY plays DESC LIMIT 10",
      startUtc
    );

    const customerActivity = await all<{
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

    const totalRevenueRow = await get<{ s: number | null }>("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'completed'");
    const totalPlaysRow = await get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history");
    const totalUsersRow = await get<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'");
    const totalRevenue = Number(totalRevenueRow?.s ?? 0);
    const totalPlays = Number(totalPlaysRow?.c ?? 0);
    const totalUsers = Number(totalUsersRow?.c ?? 0);

    const [daily, weekly, monthly, yearly] = await Promise.all([
      getRevenue("daily"),
      getRevenue("weekly"),
      getRevenue("monthly"),
      getRevenue("yearly"),
    ]);

    const popular30WithTitles = await Promise.all(
      popular30.map(async (p) => {
        const song = await get<{ title: string; artist: string }>("SELECT title, artist FROM songs WHERE id = ?", p.song_id);
        return { ...p, plays: Number(p.plays), title: song?.title ?? "Unknown", artist: song?.artist ?? "Unknown" };
      })
    );

    return json({
      generatedAt: new Date().toISOString(),
      revenue: { daily, weekly, monthly, yearly },
      utilizationDays: days,
      popular,
      popular30: popular30WithTitles,
      customerActivity,
      totals: { revenue: totalRevenue, users: totalUsers, plays: totalPlays },
    });
  } catch (err) {
    return handleError(err);
  }
}
