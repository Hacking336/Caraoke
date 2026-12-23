import { getCurrentUser } from "@/lib/auth";
import { all, get } from "@/lib/db";
import { handleError, json } from "@/lib/http";
import { getRevenue } from "@/lib/reports";
import { addDaysStr, manilaToday, manilaToUtc } from "@/lib/time";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "admin") {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    }

    const todayManila = manilaToday();
    const startUtc = manilaToUtc(todayManila, "00:00").toISOString();
    const endUtc = manilaToUtc(addDaysStr(todayManila, 1), "00:00").toISOString();
    const now = new Date();

    // ---------- Active users ----------
    const activeUsers = await all<{ userId: number; name: string; startedAt: string }>(
      `SELECT u.id AS "userId", u.name, MAX(ph.played_at) AS "startedAt"
       FROM play_history ph
       JOIN users u ON u.id = ph.user_id
       GROUP BY u.id, u.name
       ORDER BY MAX(ph.played_at) DESC LIMIT 10`
    );

    // ---------- Songs played today ----------
    const songsTodayRow = await get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM play_history WHERE played_at >= ? AND played_at < ?",
      startUtc,
      endUtc
    );
    const songsToday = Number(songsTodayRow?.c ?? 0);

    // ---------- Registered users ----------
    const totalUsersRow = await get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM users WHERE role = 'customer' AND status = 'active'"
    );
    const totalUsers = Number(totalUsersRow?.c ?? 0);

    // ---------- Revenue today ----------
    const revenueTodayRow = await get<{ sum: number | null }>(
      "SELECT COALESCE(SUM(amount), 0) AS sum FROM payments WHERE paid_at >= ? AND paid_at < ? AND status = 'completed'",
      startUtc,
      endUtc
    );
    const revenueToday = Number(revenueTodayRow?.sum ?? 0);

    // ---------- Pending song requests ----------
    const pendingRequestsRow = await get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM song_requests WHERE status = 'pending'"
    );
    const pendingRequests = Number(pendingRequestsRow?.c ?? 0);

    // ---------- Active users online (have playing song) ----------
    const activeOnlineRow = await get<{ c: number }>(
      "SELECT COUNT(DISTINCT user_id) AS c FROM song_queue WHERE status = 'playing'"
    );
    const activeOnline = Number(activeOnlineRow?.c ?? 0);

    // ---------- Queued songs total ----------
    const queuedSongsRow = await get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM song_queue WHERE status = 'pending'"
    );
    const queuedSongs = Number(queuedSongsRow?.c ?? 0);

    // ---------- Popular songs from play history ----------
    const popularRows = await all<{
      rank: number;
      songId: number;
      plays: number;
      lastPlayed: string;
      title: string;
      artist: string;
      album: string | null;
      genre: string;
      artwork_url: string | null;
      has_artwork: number;
      audio_status: string;
    }>(
      `SELECT ROW_NUMBER() OVER (ORDER BY total_plays DESC) AS rank,
        song_id, total_plays AS plays, last_played AS "lastPlayed", title, artist, album, genre, artwork_url, has_artwork, audio_status
       FROM (
         SELECT s.id AS song_id, s.title, s.artist, s.album, s.genre, s.artwork_url, (s.artwork_blob IS NOT NULL)::int AS has_artwork, s.audio_status,
           COUNT(ph.id) AS total_plays,
           MAX(ph.played_at) AS last_played
         FROM play_history ph
         JOIN songs s ON s.id = ph.song_id
         GROUP BY s.id
         ORDER BY total_plays DESC LIMIT 10
       ) sub`
    );

    const popular = popularRows.map((p, idx) => ({
      rank: idx + 1,
      songId: p.songId,
      plays: Number(p.plays),
      lastPlayed: p.lastPlayed,
      title: p.title,
      artist: p.artist,
      album: p.album,
      genre: p.genre,
      artwork_url: p.artwork_url,
      has_artwork: p.has_artwork,
      audio_status: p.audio_status,
    }));

    // ---------- Recent activity ----------
    const activityRows = await all<{
      id: number;
      type: string;
      message: string;
      user_id: number | null;
      is_demo: number;
      created_at: string;
    }>(
      `SELECT a.id, a.type, a.message, a.user_id, a.is_demo, a.created_at
       FROM activity_logs a
       ORDER BY a.created_at DESC LIMIT 12`
    );

    const activity = activityRows.map((a) => ({
      id: a.id,
      type: a.type,
      message: a.message,
      user_id: a.user_id,
      is_demo: a.is_demo,
      created_at: a.created_at,
    }));

    // ---------- Now playing - active users with current songs ----------
    const nowPlayingRows = await all<{
      userId: number;
      name: string;
      songId: number;
      title: string;
      artist: string;
      startedAt: string;
      position: number;
      state: string;
      queueCount: number;
    }>(
      `SELECT u.id AS "userId", u.name, q.song_id AS "songId", s.title, s.artist,
        q.started_at AS "startedAt", q.playback_position AS position,
        q.playback_state AS state,
        (SELECT COUNT(*) FROM song_queue WHERE user_id = u.id AND status = 'pending') AS "queueCount"
       FROM song_queue q
       JOIN users u ON u.id = q.user_id
       JOIN songs s ON s.id = q.song_id
       WHERE q.status = 'playing'
       ORDER BY q.started_at DESC LIMIT 10`
    );

    const nowPlaying = nowPlayingRows.map((r) => ({
      sessionId: r.userId,
      customerId: r.userId,
      customerName: r.name,
      startedAt: r.startedAt,
      current: {
        queueId: 0,
        songId: r.songId,
        title: r.title,
        artist: r.artist,
        duration_seconds: 180,
        position: r.position,
        state: r.state,
        requestedByName: r.name,
        audio_status: "demo",
      },
      queue: [],
      queueCount: r.queueCount,
    }));

    const revenue = await getRevenue("daily", null, null);

    const stats = {
      activeUsers: activeUsers.length,
      totalUsers: totalUsers,
      songsPlayedToday: songsToday,
      songsYesterday: 0,
      registeredUsers: totalUsers,
      revenueToday: revenueToday,
      revenueYesterday: 0,
      pendingRequests: pendingRequests,
      activeUsersOnline: activeOnline,
      queuedSongs: queuedSongs,
      today: todayManila,
    };

    return json({ serverNow: now.toISOString(), stats, revenue, queue: [], popular, activity, nowPlaying });
  } catch (err) {
    return handleError(err);
  }
}
