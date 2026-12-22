import { requireAdmin } from "@/lib/auth";
import { handleError, json } from "@/lib/http";
import { getRecentActivity } from "@/lib/activity";
import { getAdminRooms, getNowPlaying, getOverviewStats, getPopularSongs, getRevenue, getUpcomingQueue } from "@/lib/reports";

export async function GET() {
  try {
    await requireAdmin();
    return json({
      serverNow: new Date().toISOString(),
      stats: getOverviewStats(),
      revenue: getRevenue("daily"),
      rooms: getAdminRooms(),
      queue: getUpcomingQueue(30),
      popular: getPopularSongs(6),
      activity: getRecentActivity(15),
      nowPlaying: getNowPlaying(),
    });
  } catch (err) {
    return handleError(err);
  }
}
