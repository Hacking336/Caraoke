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

export async function getRevenue(periodInput?: string | null, fromInput?: string | null, toInput?: string | null) {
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

  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(from)) from = today;
  if (!dateRe.test(to)) to = today;
  if (from > to) [from, to] = [to, from];
  const minDate = addDaysStr(today, -800);
  if (from < minDate) from = minDate;
  if (to > addDaysStr(today, 1)) to = today;

  const startUtc = manilaToUtc(from, "00:00").toISOString();
  const endUtc = manilaToUtc(addDaysStr(to, 1), "00:00").toISOString();

  const rows = await all<{ amount: number; paid_at: string }>(
    "SELECT amount, paid_at FROM payments WHERE status = 'completed' AND paid_at >= ? AND paid_at < ?",
    startUtc,
    endUtc
  );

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

export async function getPopularSongs(limit = 8) {
  const rows = await all<{ song_id: number; plays: number; last_played: string }>(
    `SELECT song_id, COUNT(*) AS plays, MAX(played_at) AS last_played
     FROM play_history GROUP BY song_id ORDER BY plays DESC, last_played DESC LIMIT ?`,
    limit
  );
  return Promise.all(
    rows.map(async (row, idx) => {
      const song = await getSong(row.song_id);
      return {
        rank: idx + 1,
        songId: row.song_id,
        plays: Number(row.plays),
        lastPlayed: row.last_played,
        title: song?.title ?? "Unknown song",
        artist: song?.artist ?? "Unknown artist",
        album: song?.album ?? null,
        genre: song?.genre ?? "",
        artwork_url: song?.artwork_url ?? null,
        has_artwork: song?.has_artwork ?? 0,
        audio_status: song?.audio_status ?? "unavailable",
      };
    })
  );
}

export async function getNowPlaying() {
  const rows = await all<{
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
  return rows.map((r) => ({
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
}
