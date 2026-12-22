import { all, get } from "./db";
import { effectivePlayback, getPlayingEntry, getSong, type QueueRow, type SongRow } from "./queue";
import { addDaysStr, formatPrettyDate, manilaDateStr, manilaToday, manilaToUtc } from "./time";

export type RevenuePeriod = "daily" | "weekly" | "monthly" | "yearly";

export type RevenueBucket = { key: string; label: string; short: string; total: number; count: number };

function monthLabel(yyyymm: string): { label: string; short: string } {
  const [y, m] = yyyymm.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return {
    label: d.toLocaleDateString("en-PH", { timeZone: "UTC", month: "short", year: "numeric" }),
    short: d.toLocaleDateString("en-PH", { timeZone: "UTC", month: "short" }),
  };
}

function mondayOf(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

export function getRevenue(periodInput?: string | null, fromInput?: string | null, toInput?: string | null) {
  const today = manilaToday();
  const period: RevenuePeriod = ["daily", "weekly", "monthly", "yearly"].includes(periodInput ?? "")
    ? (periodInput as RevenuePeriod)
    : "daily";

  let from = today;
  let to = today;
  if (period === "daily") {
    from = fromInput || addDaysStr(today, -6);
    to = toInput || today;
  } else if (period === "weekly") {
    from = fromInput || mondayOf(addDaysStr(today, -49));
    to = toInput || today;
  } else if (period === "monthly") {
    const parts = today.split("-").map(Number);
    const startMonth = new Date(Date.UTC(parts[0], parts[1] - 12, 1));
    from = fromInput || startMonth.toISOString().slice(0, 10);
    to = toInput || today;
  } else {
    const year = Number(today.slice(0, 4));
    from = fromInput || `${year - 2}-01-01`;
    to = toInput || today;
  }

  // Guard invalid ranges
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(from)) from = today;
  if (!dateRe.test(to)) to = today;
  if (from > to) [from, to] = [to, from];
  // Cap range to 400 days for daily detail
  const minDate = addDaysStr(today, -800);
  if (from < minDate) from = minDate;
  if (to > addDaysStr(today, 1)) to = today;

  const startUtc = manilaToUtc(from, "00:00").toISOString();
  const endUtc = manilaToUtc(addDaysStr(to, 1), "00:00").toISOString();

  const rows = all<{ amount: number; paid_at: string }>(
    "SELECT amount, paid_at FROM payments WHERE status = 'completed' AND paid_at >= ? AND paid_at < ?",
    startUtc,
    endUtc
  );

  // Build bucket keys
  const buckets: RevenueBucket[] = [];
  const keyToIdx = new Map<string, number>();
  const pushBucket = (key: string, label: string, short: string) => {
    keyToIdx.set(key, buckets.length);
    buckets.push({ key, label, short, total: 0, count: 0 });
  };

  if (period === "daily") {
    let d = from;
    let guard = 0;
    while (d <= to && guard < 800) {
      const [y, m, day] = d.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, day));
      pushBucket(d, formatPrettyDate(d), dt.toLocaleDateString("en-PH", { timeZone: "UTC", day: "numeric" }));
      d = addDaysStr(d, 1);
      guard++;
    }
  } else if (period === "weekly") {
    let w = mondayOf(from);
    let guard = 0;
    while (w <= to && guard < 200) {
      pushBucket(w, `Week of ${formatPrettyDate(w)}`, formatPrettyDate(w).split(",")[1]?.trim() ?? w);
      w = addDaysStr(w, 7);
      guard++;
    }
  } else if (period === "monthly") {
    let y = Number(from.slice(0, 4));
    let m = Number(from.slice(5, 7));
    const endY = Number(to.slice(0, 4));
    const endM = Number(to.slice(5, 7));
    let guard = 0;
    while ((y < endY || (y === endY && m <= endM)) && guard < 60) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const { label, short } = monthLabel(key);
      pushBucket(key, label, short);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
      guard++;
    }
  } else {
    const startY = Number(from.slice(0, 4));
    const endY = Number(to.slice(0, 4));
    for (let y = startY; y <= endY && y - startY < 20; y++) pushBucket(String(y), String(y), String(y));
  }

  for (const row of rows) {
    const d = manilaDateStr(row.paid_at);
    let key = d;
    if (period === "weekly") key = mondayOf(d);
    else if (period === "monthly") key = d.slice(0, 7);
    else if (period === "yearly") key = d.slice(0, 4);
    const idx = keyToIdx.get(key);
    if (idx !== undefined) {
      buckets[idx].total += Number(row.amount) || 0;
      buckets[idx].count += 1;
    }
  }

  const total = Math.round(rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0) * 100) / 100;
  const bucketTotals = buckets.map((b) => ({ ...b, total: Math.round(b.total * 100) / 100 }));

  return {
    period,
    from,
    to,
    buckets: bucketTotals,
    total,
    count: rows.length,
    average: rows.length ? Math.round((total / rows.length) * 100) / 100 : 0,
  };
}

export function getOverviewStats() {
  const today = manilaToday();
  const startUtc = manilaToUtc(today, "00:00").toISOString();
  const endUtc = manilaToUtc(addDaysStr(today, 1), "00:00").toISOString();
  const yStart = manilaToUtc(addDaysStr(today, -1), "00:00").toISOString();

  const occupied = get<{ c: number }>(
    "SELECT COUNT(DISTINCT ks.room_id) AS c FROM karaoke_sessions ks JOIN rooms r ON r.id = ks.room_id WHERE ks.status = 'active' AND r.is_active = 1"
  )?.c ?? 0;
  const totalRooms = get<{ c: number }>("SELECT COUNT(*) AS c FROM rooms WHERE is_active = 1")?.c ?? 0;

  const songsToday = get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history WHERE played_at >= ? AND played_at < ?", startUtc, endUtc)?.c ?? 0;
  const songsYesterday = get<{ c: number }>("SELECT COUNT(*) AS c FROM play_history WHERE played_at >= ? AND played_at < ?", yStart, startUtc)?.c ?? 0;

  const custRows = all<{ customer_id: number }>(
    `SELECT customer_id FROM karaoke_sessions WHERE started_at >= ? AND started_at < ?
     UNION
     SELECT customer_id FROM reservations WHERE date = ? AND status IN ('approved','checked_in','completed')`,
    startUtc,
    endUtc,
    today
  );
  const customersToday = new Set(custRows.map((r) => r.customer_id)).size;
  const yCustRows = all<{ customer_id: number }>("SELECT customer_id FROM karaoke_sessions WHERE started_at >= ? AND started_at < ?", yStart, startUtc);
  const customersYesterday = new Set(yCustRows.map((r) => r.customer_id)).size;

  const revToday = get<{ s: number | null }>("SELECT SUM(amount) AS s FROM payments WHERE status = 'completed' AND paid_at >= ? AND paid_at < ?", startUtc, endUtc)?.s ?? 0;
  const revYesterday = get<{ s: number | null }>("SELECT SUM(amount) AS s FROM payments WHERE status = 'completed' AND paid_at >= ? AND paid_at < ?", yStart, startUtc)?.s ?? 0;

  const pendingReservations = get<{ c: number }>("SELECT COUNT(*) AS c FROM reservations WHERE status = 'pending'")?.c ?? 0;
  const pendingRequests = get<{ c: number }>("SELECT COUNT(*) AS c FROM song_requests WHERE status = 'pending'")?.c ?? 0;
  const activeSessions = get<{ c: number }>("SELECT COUNT(*) AS c FROM karaoke_sessions WHERE status = 'active'")?.c ?? 0;
  const queuedSongs = get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE status = 'pending'")?.c ?? 0;

  return {
    activeRooms: occupied,
    totalRooms,
    songsToday,
    songsYesterday,
    customersToday,
    customersYesterday,
    revenueToday: Math.round(revToday * 100) / 100,
    revenueYesterday: Math.round(revYesterday * 100) / 100,
    pendingReservations,
    pendingRequests,
    activeSessions,
    queuedSongs,
    today,
  };
}

export type AdminRoomView = {
  id: number;
  name: string;
  capacity: number;
  hourly_rate: number;
  status: string;
  is_active: number;
  description: string | null;
  session: null | {
    id: number;
    customer_id: number;
    customer_name: string;
    guest_count: number;
    started_at: string;
    planned_end_at: string | null;
    reservation_id: number | null;
  };
  current: null | {
    queueId: number;
    songId: number;
    title: string;
    artist: string;
    duration_seconds: number;
    position: number;
    state: string;
    requested_by_name: string;
  };
  queueCount: number;
};

export function getAdminRooms(): AdminRoomView[] {
  const rooms = all<{ id: number; name: string; capacity: number; hourly_rate: number; status: string; is_active: number; description: string | null }>(
    "SELECT id, name, capacity, hourly_rate, status, is_active, description FROM rooms ORDER BY id ASC"
  );
  return rooms.map((room) => {
    const session = get<{
      id: number; customer_id: number; customer_name: string; guest_count: number; started_at: string; planned_end_at: string | null; reservation_id: number | null;
    }>(
      `SELECT ks.id, ks.customer_id, u.name AS customer_name, ks.guest_count, ks.started_at, ks.planned_end_at, ks.reservation_id
       FROM karaoke_sessions ks JOIN users u ON u.id = ks.customer_id
       WHERE ks.room_id = ? AND ks.status = 'active' LIMIT 1`,
      room.id
    );
    let current: AdminRoomView["current"] = null;
    let queueCount = 0;
    if (session) {
      const playing: QueueRow | null = getPlayingEntry(session.id);
      if (playing) {
        const song: SongRow | undefined = getSong(playing.song_id);
        const player = get<{ name: string }>("SELECT name FROM users WHERE id = ?", playing.requested_by);
        if (song) {
          const pb = effectivePlayback(playing, song.duration_seconds);
          current = {
            queueId: playing.id,
            songId: song.id,
            title: song.title,
            artist: song.artist,
            duration_seconds: song.duration_seconds,
            position: pb.position,
            state: pb.state,
            requested_by_name: player?.name ?? "Customer",
          };
        }
      }
      queueCount = get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE session_id = ? AND status = 'pending'", session.id)?.c ?? 0;
    }
    return {
      ...room,
      session: session ?? null,
      current,
      queueCount,
    };
  });
}

export function getUpcomingQueue(limit = 40) {
  const rows = all<{
    queueId: number; sessionId: number; roomId: number; roomName: string; position: number; createdAt: string;
    requestedByName: string; songId: number;
  }>(
    `SELECT q.id AS queueId, q.session_id AS sessionId, q.room_id AS roomId, r.name AS roomName, q.position, q.created_at AS createdAt,
            u.name AS requestedByName, q.song_id AS songId
     FROM song_queue q
     JOIN karaoke_sessions ks ON ks.id = q.session_id AND ks.status = 'active'
     JOIN rooms r ON r.id = q.room_id
     JOIN users u ON u.id = q.requested_by
     WHERE q.status = 'pending'
     ORDER BY r.name ASC, q.position ASC, q.id ASC
     LIMIT ?`,
    limit
  );
  return rows.map((row) => {
    const song = getSong(row.songId);
    return {
      ...row,
      title: song?.title ?? "Unknown song",
      artist: song?.artist ?? "Unknown artist",
      duration_seconds: song?.duration_seconds ?? 0,
      audio_status: song?.audio_status ?? "unavailable",
      status: "pending" as const,
    };
  });
}

export function getPopularSongs(limit = 8) {
  const rows = all<{ song_id: number; plays: number; last_played: string }>(
    `SELECT song_id, COUNT(*) AS plays, MAX(played_at) AS last_played
     FROM play_history GROUP BY song_id ORDER BY plays DESC, last_played DESC LIMIT ?`,
    limit
  );
  return rows.map((row, idx) => {
    const song = getSong(row.song_id);
    return {
      rank: idx + 1,
      songId: row.song_id,
      plays: row.plays,
      lastPlayed: row.last_played,
      title: song?.title ?? "Unknown song",
      artist: song?.artist ?? "Unknown artist",
      album: song?.album ?? null,
      genre: song?.genre ?? "",
      artwork_url: song?.artwork_url ?? null,
      has_artwork: song?.has_artwork ?? 0,
      audio_status: song?.audio_status ?? "unavailable",
    };
  });
}

export function getNowPlaying() {
  const sessions = all<{
    sessionId: number; roomId: number; roomName: string; customerId: number; customerName: string; guestCount: number;
    startedAt: string; plannedEndAt: string | null;
  }>(
    `SELECT ks.id AS sessionId, ks.room_id AS roomId, r.name AS roomName, ks.customer_id AS customerId, u.name AS customerName,
            ks.guest_count AS guestCount, ks.started_at AS startedAt, ks.planned_end_at AS plannedEndAt
     FROM karaoke_sessions ks JOIN rooms r ON r.id = ks.room_id JOIN users u ON u.id = ks.customer_id
     WHERE ks.status = 'active' ORDER BY r.name ASC`
  );
  return sessions.map((s) => {
    const playing = getPlayingEntry(s.sessionId);
    let current: null | {
      queueId: number; songId: number; title: string; artist: string; duration_seconds: number; position: number; state: string;
      requestedByName: string; audio_status: string;
    } = null;
    if (playing) {
      const song = getSong(playing.song_id);
      const player = get<{ name: string }>("SELECT name FROM users WHERE id = ?", playing.requested_by);
      if (song) {
        const pb = effectivePlayback(playing, song.duration_seconds);
        current = {
          queueId: playing.id,
          songId: song.id,
          title: song.title,
          artist: song.artist,
          duration_seconds: song.duration_seconds,
          position: pb.position,
          state: pb.state,
          requestedByName: player?.name ?? "Customer",
          audio_status: song.audio_status,
        };
      }
    }
    return {
      ...s,
      current,
      queue: getUpcomingQueue(50).filter((q) => q.sessionId === s.sessionId),
      queueCount: get<{ c: number }>("SELECT COUNT(*) AS c FROM song_queue WHERE session_id = ? AND status = 'pending'", s.sessionId)?.c ?? 0,
    };
  });
}
