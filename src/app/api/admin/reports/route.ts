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

    const rooms = all<{ id: number; name: string; capacity: number; hourly_rate: number; status: string; is_active: number }>(
      "SELECT id, name, capacity, hourly_rate, status, is_active FROM rooms ORDER BY name ASC"
    );
    const now = Date.now();
    const roomUtilization = rooms.map((room) => {
      const sessions = all<{ started_at: string; ended_at: string | null; status: string }>(
        "SELECT started_at, ended_at, status FROM karaoke_sessions WHERE room_id = ? AND started_at >= ?",
        room.id,
        startUtc
      );
      let seconds = 0;
      for (const s of sessions) {
        const start = new Date(s.started_at).getTime();
        const end = s.ended_at ? new Date(s.ended_at).getTime() : now;
        if (end > start) seconds += (end - start) / 1000;
      }
      const hours = seconds / 3600;
      const capacityHours = days * dailyHours;
      const utilization = capacityHours > 0 ? Math.min(100, Math.round((hours / capacityHours) * 1000) / 10) : 0;
      const revenue = get<{ s: number | null }>(
        "SELECT COALESCE(SUM(p.amount), 0) AS s FROM payments p JOIN karaoke_sessions ks ON ks.id = p.session_id WHERE ks.room_id = ? AND p.status = 'completed' AND p.paid_at >= ?",
        room.id,
        startUtc
      )?.s ?? 0;
      return {
        roomId: room.id,
        name: room.name,
        status: room.status,
        is_active: room.is_active,
        sessions: sessions.length,
        hours: Math.round(hours * 10) / 10,
        utilization,
        revenue: Math.round(revenue * 100) / 100,
      };
    });

    const popular = getPopularSongs(10);
    const popular30 = all<{ song_id: number; plays: number }>(
      "SELECT song_id, COUNT(*) AS plays FROM play_history WHERE played_at >= ? GROUP BY song_id ORDER BY plays DESC LIMIT 10",
      startUtc
    );

    const customerActivity = all<{
      id: number; name: string; email: string; sessions: number; plays: number; spent: number; last_visit: string | null;
    }>(
      `SELECT u.id, u.name, u.email,
              (SELECT COUNT(*) FROM karaoke_sessions ks WHERE ks.customer_id = u.id AND ks.started_at >= ?) AS sessions,
              (SELECT COUNT(*) FROM play_history ph WHERE ph.user_id = u.id AND ph.played_at >= ?) AS plays,
              (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.customer_id = u.id AND p.status = 'completed' AND p.paid_at >= ?) AS spent,
              (SELECT MAX(ks.started_at) FROM karaoke_sessions ks WHERE ks.customer_id = u.id) AS last_visit
       FROM users u WHERE u.role = 'customer'
       ORDER BY plays DESC, spent DESC LIMIT 8`,
      startUtc, startUtc, startUtc
    );

    const reservationSummary = all<{ status: string; count: number }>("SELECT status, COUNT(*) AS count FROM reservations GROUP BY status");
    const upcomingReservations = get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM reservations WHERE date >= ? AND date <= ? AND status IN ('pending','approved')",
      today,
      addDaysStr(today, 7)
    )?.count ?? 0;
    const totalRevenue = get<{ s: number | null }>("SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE status = 'completed'")?.s ?? 0;
    const totalSessions = get<{ c: number }>("SELECT COUNT(*) AS c FROM karaoke_sessions")?.c ?? 0;
    const totalPlays = get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history")?.c ?? 0;

    return json({
      generatedAt: new Date().toISOString(),
      revenue: {
        daily: getRevenue("daily"),
        weekly: getRevenue("weekly"),
        monthly: getRevenue("monthly"),
        yearly: getRevenue("yearly"),
      },
      roomUtilization,
      utilizationDays: days,
      popular,
      popular30: popular30.map((p) => {
        const song = get<{ title: string; artist: string }>("SELECT title, artist FROM songs WHERE id = ?", p.song_id);
        return { ...p, title: song?.title ?? "Unknown", artist: song?.artist ?? "Unknown" };
      }),
      customerActivity,
      reservationSummary,
      upcomingReservations,
      totals: { revenue: totalRevenue, sessions: totalSessions, plays: totalPlays },
    });
  } catch (err) {
    return handleError(err);
  }
}
