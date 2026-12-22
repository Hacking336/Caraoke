import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { hashPassword } from "./password";
import { DEFAULT_SETTINGS } from "./settings-defaults";
import { addDaysStr, manilaToday, manilaToUtc } from "./time";

type SqlParam = SQLInputValue;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function buildTiming(lines: [number, number, string][]) {
  return {
    lines: lines.map(([start, end, text]) => {
      const words = text.split(/\s+/);
      const weights = words.map((w) => w.length + 1);
      const total = weights.reduce((a, b) => a + b, 0);
      let t = start;
      const outWords = words.map((w, i) => {
        const d = ((end - start) * weights[i]) / total;
        const word = { start: round2(t), end: round2(t + d), text: w };
        t += d;
        return word;
      });
      return { start, end, text, words: outWords };
    }),
  };
}

const LYRICS: Record<string, [number, number, string][]> = {
  "lilac-lanterns": [
    [5.2, 9.0, "Lanterns in the lilac sky"],
    [9.6, 13.4, "Paint the night in violet light"],
    [14.0, 18.0, "Every little star we find"],
    [18.6, 22.6, "Keeps our shadows warm tonight"],
    [23.2, 27.2, "Hold the melody we made"],
    [27.8, 31.8, "Let it glow and never fade"],
    [32.4, 36.4, "Lanterns in the lilac sky"],
    [37.0, 41.0, "Sing it soft and say goodbye"],
  ],
  "neon-harbor": [
    [4.4, 8.0, "Neon harbor, waves of blue"],
    [8.6, 12.2, "Call the city, bring it through"],
    [12.8, 16.4, "Lights are running down the pier"],
    [17.0, 20.6, "Every echo brings you near"],
    [21.2, 24.8, "Sail the static, ride the sound"],
    [25.4, 29.0, "Turn the volume up around"],
    [29.6, 33.2, "Neon harbor, hold the line"],
    [33.8, 37.4, "One more chorus, one more sign"],
  ],
  "paper-moon-parade": [
    [4.0, 7.4, "Underneath the paper moon"],
    [8.0, 11.4, "Drummers marching out of tune"],
    [12.0, 15.4, "Step together, clap your hands"],
    [16.0, 19.4, "Music travels where it lands"],
    [20.0, 23.4, "Parade of colors in the street"],
    [24.0, 27.4, "Everybody move your feet"],
    [28.0, 31.4, "Paper moon is shining bright"],
    [32.0, 35.4, "Sing with us into the night"],
  ],
  "midnight-jeepney": [
    [4.8, 8.8, "Hatid ako ng hanging gabi"],
    [9.4, 13.4, "Ilaw ng lungsod, gabay ko"],
    [14.0, 18.0, "Sa bawat kanto may ngiti"],
    [18.6, 22.6, "Awit natin ang dala ko"],
    [23.2, 27.2, "Sakay na, sakay na, kaibigan"],
    [27.8, 31.8, "Hanggang sa dulo ng daan"],
    [32.4, 36.4, "Midnight jeepney, dalhin mo ako"],
    [37.0, 40.5, "Sa himig ng ating bayan"],
  ],
  "tahan-na-umaga-na": [
    [6.3, 11.4, "Pikit mata, hinga nang malalim"],
    [12.1, 17.2, "Ang lungkot ay lilipas din"],
    [17.9, 23.0, "Huwag kang mag-isa, narito ako"],
    [23.8, 28.9, "Sabay nating haharapin ang umaga"],
    [29.7, 34.8, "Tahan na, tahan na, mahal kita"],
    [35.6, 40.7, "Bagong araw, bagong pag-asa"],
    [41.5, 44.5, "Tahan na, tahan na"],
  ],
};

type DemoSeed = {
  key: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  language: string;
  duration: number;
  audio: string;
  guide?: string;
  hasLyrics?: boolean;
};

const DEMO_SONGS: DemoSeed[] = [
  { key: "lilac-lanterns", title: "Lilac Lanterns", artist: "The Caraoke Demo Ensemble", album: "Original Demo Sessions, Vol. 1", genre: "Pop", language: "English", duration: 48, audio: "/audio/lilac-lanterns.wav", guide: "/audio/lilac-lanterns-guide.wav", hasLyrics: true },
  { key: "neon-harbor", title: "Neon Harbor", artist: "The Caraoke Demo Ensemble", album: "Original Demo Sessions, Vol. 1", genre: "Pop", language: "English", duration: 44, audio: "/audio/neon-harbor.wav", hasLyrics: true },
  { key: "paper-moon-parade", title: "Paper Moon Parade", artist: "The Caraoke Demo Ensemble", album: "Original Demo Sessions, Vol. 2", genre: "Pop", language: "English", duration: 40, audio: "/audio/paper-moon-parade.wav", hasLyrics: true },
  { key: "midnight-jeepney", title: "Midnight Jeepney", artist: "The Caraoke Demo Ensemble", album: "Original Demo Sessions, Vol. 2", genre: "OPM", language: "Filipino", duration: 42, audio: "/audio/midnight-jeepney.wav", hasLyrics: true },
  { key: "tahan-na-umaga-na", title: "Tahan Na, Umaga Na", artist: "The Caraoke Demo Ensemble", album: "Original Demo Sessions, Vol. 2", genre: "Ballad", language: "Filipino", duration: 46, audio: "/audio/tahan-na-umaga-na.wav", guide: "/audio/tahan-na-umaga-na-guide.wav", hasLyrics: true },
  { key: "harbor-lights-instrumental", title: "Harbor Lights (Instrumental)", artist: "The Caraoke Demo Ensemble", album: "Original Demo Sessions, Vol. 3", genre: "Classic", language: "Instrumental", duration: 40, audio: "/audio/harbor-lights-instrumental.wav" },
];

const METADATA_SONGS: { title: string; artist: string; album: string; genre: string; language: string; duration: number }[] = [
  { title: "Tadhana", artist: "Up Dharma Down", album: "Capacities", genre: "OPM", language: "Filipino", duration: 254 },
  { title: "Bawat Daan", artist: "Ebe Dancel", album: "Bawat Daan", genre: "OPM", language: "Filipino", duration: 271 },
  { title: "Huling El Bimbo", artist: "Eraserheads", album: "Cutterpillow", genre: "OPM", language: "Filipino", duration: 335 },
  { title: "Magasin", artist: "Eraserheads", album: "Cutterpillow", genre: "OPM", language: "Filipino", duration: 288 },
  { title: "Kahit Isang Saglit", artist: "Martin Nievera", album: "Kahit Isang Saglit", genre: "Love Songs", language: "Filipino", duration: 268 },
  { title: "Before I Let You Go", artist: "Freestyle", album: "Freestyle Greatest Hits", genre: "Ballad", language: "Filipino", duration: 242 },
  { title: "Perfect", artist: "Ed Sheeran", album: "Divide", genre: "Pop", language: "English", duration: 263 },
  { title: "Someone Like You", artist: "Adele", album: "21", genre: "Ballad", language: "English", duration: 285 },
  { title: "Someone You Loved", artist: "Lewis Capaldi", album: "Divinely Uninspired", genre: "Ballad", language: "English", duration: 182 },
  { title: "Just the Way You Are", artist: "Bruno Mars", album: "Doo-Wops & Hooligans", genre: "R&B", language: "English", duration: 220 },
  { title: "All of Me", artist: "John Legend", album: "Love in the Future", genre: "R&B", language: "English", duration: 269 },
  { title: "Bohemian Rhapsody", artist: "Queen", album: "A Night at the Opera", genre: "Rock", language: "English", duration: 355 },
  { title: "Sweet Child O' Mine", artist: "Guns N' Roses", album: "Appetite for Destruction", genre: "Rock", language: "English", duration: 356 },
  { title: "Livin' on a Prayer", artist: "Bon Jovi", album: "Slippery When Wet", genre: "Rock", language: "English", duration: 249 },
  { title: "I Will Always Love You", artist: "Whitney Houston", album: "The Bodyguard", genre: "Love Songs", language: "English", duration: 273 },
  { title: "My Heart Will Go On", artist: "Celine Dion", album: "Let's Talk About Love", genre: "Ballad", language: "English", duration: 280 },
  { title: "Dynamite", artist: "BTS", album: "BE", genre: "K-Pop", language: "Korean", duration: 199 },
  { title: "Through the Night", artist: "IU", album: "Palette", genre: "K-Pop", language: "Korean", duration: 253 },
  { title: "OMG", artist: "NewJeans", album: "Get Up", genre: "K-Pop", language: "Korean", duration: 212 },
  { title: "Don't Stop Believin'", artist: "Journey", album: "Escape", genre: "Classic", language: "English", duration: 250 },
  { title: "Take My Breath Away", artist: "Berlin", album: "Top Gun", genre: "Classic", language: "English", duration: 224 },
  { title: "The Prayer", artist: "Celine Dion & Andrea Bocelli", album: "These Are Special Times", genre: "Duets", language: "English", duration: 269 },
  { title: "On the Wings of Love", artist: "Regine Velasquez & Jeffrey Osborne", album: "Classic Duets", genre: "Duets", language: "English", duration: 285 },
  { title: "Lovin' You", artist: "Minnie Riperton", album: "Perfect Angel", genre: "Classic", language: "English", duration: 222 },
];

const CUSTOMERS = [
  { email: "maria@caraoke.ph", name: "Maria Clara Reyes", phone: "+63 917 555 0101", tier: "Gold" },
  { email: "juan@caraoke.ph", name: "Juan Miguel Dela Cruz", phone: "+63 917 555 0102", tier: "Silver" },
  { email: "ana@caraoke.ph", name: "Ana Liza Ramos", phone: "+63 917 555 0103", tier: "Gold" },
  { email: "mark@caraoke.ph", name: "Mark Anthony Villanueva", phone: "+63 917 555 0104", tier: "Regular" },
  { email: "kim@caraoke.ph", name: "Kimberly Tan", phone: "+63 917 555 0105", tier: "Silver" },
  { email: "luis@caraoke.ph", name: "Luis Gabriel Mendoza", phone: "+63 917 555 0106", tier: "Regular" },
  { email: "sofia@caraoke.ph", name: "Sofia Isabel Garcia", phone: "+63 917 555 0107", tier: "Silver" },
  { email: "paolo@caraoke.ph", name: "Paolo Miguel Torres", phone: "+63 917 555 0108", tier: "Regular" },
  { email: "bea@caraoke.ph", name: "Beatrice Alonzo", phone: "+63 917 555 0109", tier: "Regular" },
  { email: "ryan@caraoke.ph", name: "Ryan Christopher Lim", phone: "+63 917 555 0110", tier: "Gold" },
];

const INVENTORY = [
  { name: "Wireless Microphone (Pro)", category: "Microphone", total_qty: 24, available_qty: 18, damaged_qty: 3, status: "active", notes: "3 units need capsule replacement" },
  { name: "Wired Microphone", category: "Microphone", total_qty: 12, available_qty: 9, damaged_qty: 1, status: "active", notes: "Spares in stock room" },
  { name: "Audio Mixer 12-Channel", category: "Mixer", total_qty: 6, available_qty: 5, damaged_qty: 0, status: "active", notes: "" },
  { name: "Powered Speaker Pair", category: "Speaker", total_qty: 12, available_qty: 10, damaged_qty: 1, status: "active", notes: "" },
  { name: "Karaoke Touchscreen Kiosk", category: "Kiosk", total_qty: 12, available_qty: 11, damaged_qty: 0, status: "active", notes: "One unit under repair" },
  { name: "HDMI Cable 5m", category: "Cable", total_qty: 20, available_qty: 17, damaged_qty: 2, status: "active", notes: "" },
  { name: "LED Stage Light Bar", category: "Lighting", total_qty: 16, available_qty: 15, damaged_qty: 0, status: "active", notes: "" },
  { name: "Mic Sanitizer Station", category: "Hygiene", total_qty: 8, available_qty: 8, damaged_qty: 0, status: "active", notes: "Refill every closing" },
  { name: "Remote Control", category: "Accessory", total_qty: 14, available_qty: 12, damaged_qty: 1, status: "active", notes: "" },
  { name: "Spare XLR Cables (set)", category: "Cable", total_qty: 10, available_qty: 6, damaged_qty: 1, status: "maintenance", notes: "3 sets under inspection" },
];

function iso(d: Date): string {
  return d.toISOString();
}

export function seedDatabase(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (existing.c > 0) return;

  const rng = mulberry32(20261222);
  const now = new Date();
  const today = manilaToday();

  const run = (sql: string, ...params: SqlParam[]) => db.prepare(sql).run(...params);
  const lastId = () => Number((db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number }).id);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length) % arr.length];

  db.exec("BEGIN");
  try {
    // ---------- Settings ----------
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      run("INSERT INTO settings (key, value) VALUES (?, ?)", key, value);
    }

    // ---------- Users ----------
    const userIds: Record<string, number> = {};
    const adminHash = hashPassword("Admin123!");
    run("INSERT INTO users (email, password_hash, name, role, status, created_at) VALUES (?, ?, ?, 'admin', 'active', ?)", "admin@caraoke.ph", adminHash, "Maricel Santos", iso(new Date(now.getTime() - 200 * 86400000)));
    userIds["admin"] = lastId();

    const custHash = hashPassword("Customer123!");
    for (let i = 0; i < CUSTOMERS.length; i++) {
      const c = CUSTOMERS[i];
      const created = new Date(now.getTime() - (180 - i * 12) * 86400000);
      run("INSERT INTO users (email, password_hash, name, role, status, created_at) VALUES (?, ?, ?, 'customer', ?, ?)", c.email, custHash, c.name, c.email === "bea@caraoke.ph" ? "inactive" : "active", iso(created));
      const id = lastId();
      userIds[c.email] = id;
      run("INSERT INTO customer_profiles (user_id, phone, tier, joined_at) VALUES (?, ?, ?, ?)", id, c.phone, c.tier, iso(created));
    }

    // ---------- Songs ----------
    const songIds: Record<string, number> = {};
    const songWeights: { id: number; weight: number; duration: number; demo: number }[] = [];
    const demoWeights: Record<string, number> = { "lilac-lanterns": 34, "neon-harbor": 28, "paper-moon-parade": 22, "midnight-jeepney": 24, "tahan-na-umaga-na": 20, "harbor-lights-instrumental": 10 };

    for (let i = 0; i < DEMO_SONGS.length; i++) {
      const s = DEMO_SONGS[i];
      const created = iso(new Date(now.getTime() - (40 - i) * 86400000));
      run(
        `INSERT INTO songs (title, artist, album, genre, language, duration_seconds, audio_url, guide_audio_url, audio_status, audio_source, lyrics_source, is_demo, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'demo', 'Original demo recording (Caraoke)', ?, 1, 1, ?)`,
        s.title, s.artist, s.album, s.genre, s.language, s.duration, s.audio, s.guide ?? null, LYRICS[s.key] ? "Original demo lyrics (Caraoke)" : null, created
      );
      const id = lastId();
      songIds[s.key] = id;
      if (LYRICS[s.key]) {
        run("INSERT INTO song_lyrics (song_id, provider, is_synced, timing_json, updated_at) VALUES (?, 'original', 1, ?, ?)", id, JSON.stringify(buildTiming(LYRICS[s.key])), created);
      }
      songWeights.push({ id, weight: demoWeights[s.key] ?? 10, duration: s.duration, demo: 1 });
    }

    const metaWeights: Record<string, number> = {
      "Tadhana": 18, "Bawat Daan": 10, "Huling El Bimbo": 15, "Magasin": 11, "Kahit Isang Saglit": 8,
      "Before I Let You Go": 9, "Perfect": 16, "Someone Like You": 12, "Someone You Loved": 10,
      "Just the Way You Are": 9, "All of Me": 9, "Bohemian Rhapsody": 8, "Sweet Child O' Mine": 6,
      "Livin' on a Prayer": 6, "I Will Always Love You": 9, "My Heart Will Go On": 8, "Dynamite": 13,
      "Through the Night": 11, "OMG": 9, "Don't Stop Believin'": 7, "Take My Breath Away": 5,
      "The Prayer": 5, "On the Wings of Love": 6, "Lovin' You": 4,
    };
    for (let i = 0; i < METADATA_SONGS.length; i++) {
      const s = METADATA_SONGS[i];
      const created = iso(new Date(now.getTime() - (30 - (i % 20)) * 86400000));
      run(
        `INSERT INTO songs (title, artist, album, genre, language, duration_seconds, audio_url, audio_status, audio_source, is_demo, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'unavailable', 'Awaiting licensed karaoke audio', 0, 1, ?)`,
        s.title, s.artist, s.album, s.genre, s.language, s.duration, created
      );
      const id = lastId();
      songIds[s.title] = id;
      songWeights.push({ id, weight: metaWeights[s.title] ?? 5, duration: s.duration, demo: 0 });
    }

    const totalWeight = songWeights.reduce((a, b) => a + b.weight, 0);
    const weightedSong = () => {
      let r = rng() * totalWeight;
      for (const sw of songWeights) {
        r -= sw.weight;
        if (r <= 0) return sw;
      }
      return songWeights[0];
    };
    const demoPlayable = ["lilac-lanterns", "neon-harbor", "paper-moon-parade", "midnight-jeepney", "tahan-na-umaga-na", "harbor-lights-instrumental"];

    // ---------- Activity helper ----------
    const activity = (type: string, message: string, createdAt: Date | string, userId: number | null = null) => {
      run("INSERT INTO activity_logs (type, message, user_id, is_demo, created_at) VALUES (?, ?, ?, 1, ?)", type, message, userId, typeof createdAt === "string" ? createdAt : iso(createdAt));
    };

    // ---------- Past play history for last 60 days ----------
    const customerEmails = CUSTOMERS.filter(c => c.email !== "bea@caraoke.ph").map(c => c.email);
    for (let offset = 60; offset >= 1; offset--) {
      const dateStr = addDaysStr(today, -offset);
      const plays = Math.floor(rng() * 4) + 2;
      for (let p = 0; p < plays; p++) {
        const email = pick(customerEmails);
        const sw = weightedSong();
        const hour = 10 + Math.floor(rng() * 12);
        const minute = Math.floor(rng() * 60);
        const playedAt = manilaToUtc(dateStr, `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
        const dur = Math.min(sw.duration, 30 + Math.floor(rng() * 120));
        run("INSERT INTO play_history (user_id, song_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, 1)", userIds[email], sw.id, iso(playedAt), dur);
      }
    }

    // ---------- Today play history ----------
    const todayPlays = 8;
    for (let p = 0; p < todayPlays; p++) {
      const email = pick(customerEmails);
      const key = demoPlayable[Math.floor(rng() * demoPlayable.length)];
      const sid = songIds[key];
      const sw = songWeights.find((x) => x.id === sid)!;
      const hour = 9 + Math.floor(rng() * 8);
      const minute = Math.floor(rng() * 60);
      const playedAt = manilaToUtc(today, `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
      run("INSERT INTO play_history (user_id, song_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, 1)", userIds[email], sid, iso(playedAt), sw.duration);
      activity("song_played", `${DEMO_SONGS.find((d) => d.key === key)?.title} by ${DEMO_SONGS.find((d) => d.key === key)?.artist} finished playing`, playedAt, userIds[email]);
    }

    // ---------- Payments (revenue) ----------
    const methods = ["cash", "cash", "cash", "gcash", "gcash", "maya", "card"];
    for (let offset = 60; offset >= 0; offset--) {
      const dateStr = addDaysStr(today, -offset);
      const count = Math.floor(rng() * 3) + 2;
      for (let i = 0; i < count; i++) {
        const email = pick(customerEmails);
        const amount = 300 + Math.floor(rng() * 1200);
        const hour = 11 + Math.floor(rng() * 12);
        const minute = Math.floor(rng() * 60);
        const paidAt = manilaToUtc(dateStr, `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
        const method = pick(methods);
        run("INSERT INTO payments (customer_id, amount, method, status, note, is_demo, paid_at, created_at) VALUES (?, ?, ?, 'completed', ?, 1, ?, ?)", userIds[email], amount, method, "Online karaoke session", iso(paidAt), iso(paidAt));
        activity("payment_received", `Payment received: ₱${amount.toLocaleString("en-PH")} (${method})`, paidAt, userIds[email]);
      }
    }

    // ---------- Active user queues (Maria active, etc.) ----------
    type ActiveSeed = {
      email: string;
      current: string;
      currentPosition: number;
      pending: { key: string }[];
    };
    const activeSeeds: ActiveSeed[] = [
      {
        email: "maria@caraoke.ph",
        current: "lilac-lanterns",
        currentPosition: 6,
        pending: [{ key: "neon-harbor" }, { key: "midnight-jeepney" }, { key: "paper-moon-parade" }],
      },
      {
        email: "juan@caraoke.ph",
        current: "neon-harbor",
        currentPosition: 9,
        pending: [{ key: "paper-moon-parade" }, { key: "Perfect" }],
      },
      {
        email: "ana@caraoke.ph",
        current: "tahan-na-umaga-na",
        currentPosition: 4,
        pending: [{ key: "midnight-jeepney" }],
      },
      {
        email: "mark@caraoke.ph",
        current: "harbor-lights-instrumental",
        currentPosition: 2,
        pending: [{ key: "tahan-na-umaga-na" }],
      },
    ];

    for (const a of activeSeeds) {
      const curSongId = songIds[a.current];
      const startedAt = new Date(now.getTime() - 5 * 60000);
      run(
        `INSERT INTO song_queue (user_id, song_id, requested_by, position, status, created_at, started_at, playback_position, playback_state, playback_updated_at)
         VALUES (?, ?, ?, 0, 'playing', ?, ?, ?, 'playing', ?)`,
        userIds[a.email], curSongId, userIds[a.email], iso(startedAt), iso(startedAt), a.currentPosition, iso(now)
      );
      const curDemo = DEMO_SONGS.find((d) => d.key === a.current)!;
      activity("song_added", `${curDemo.title} by ${curDemo.artist} started playing`, startedAt, userIds[a.email]);

      let pos = 1;
      for (const p of a.pending) {
        const createdAt = new Date(now.getTime() - 2 * 60000);
        run(
          `INSERT INTO song_queue (user_id, song_id, requested_by, position, status, created_at, playback_state)
           VALUES (?, ?, ?, ?, 'pending', ?, 'stopped')`,
          userIds[a.email], songIds[p.key], userIds[a.email], pos++, iso(createdAt)
        );
      }
    }

    // ---------- Favorites & playlists ----------
    const fav = (email: string, key: string, daysAgo: number) => {
      run("INSERT OR IGNORE INTO favorites (user_id, song_id, created_at) VALUES (?, ?, ?)", userIds[email], songIds[key], iso(new Date(now.getTime() - daysAgo * 86400000)));
    };
    fav("maria@caraoke.ph", "lilac-lanterns", 12);
    fav("maria@caraoke.ph", "neon-harbor", 9);
    fav("maria@caraoke.ph", "tahan-na-umaga-na", 7);
    fav("maria@caraoke.ph", "Tadhana", 5);
    fav("maria@caraoke.ph", "Perfect", 3);
    fav("juan@caraoke.ph", "neon-harbor", 6);
    fav("juan@caraoke.ph", "paper-moon-parade", 4);
    fav("ana@caraoke.ph", "tahan-na-umaga-na", 8);
    fav("kim@caraoke.ph", "Dynamite", 5);
    fav("ryan@caraoke.ph", "Huling El Bimbo", 2);

    const addPlaylist = (email: string, name: string, keys: string[], daysAgo: number) => {
      const created = iso(new Date(now.getTime() - daysAgo * 86400000));
      run("INSERT INTO playlists (user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)", userIds[email], name, created, created);
      const plId = lastId();
      keys.forEach((k, i) => {
        run("INSERT INTO playlist_songs (playlist_id, song_id, position, added_at) VALUES (?, ?, ?, ?)", plId, songIds[k], i + 1, created);
      });
    };
    addPlaylist("maria@caraoke.ph", "Friday Night Set", ["lilac-lanterns", "neon-harbor", "paper-moon-parade", "midnight-jeepney"], 10);
    addPlaylist("maria@caraoke.ph", "OPM Hugot", ["Tadhana", "tahan-na-umaga-na", "midnight-jeepney", "Bawat Daan"], 6);
    addPlaylist("juan@caraoke.ph", "Warmups", ["paper-moon-parade", "Perfect", "neon-harbor"], 5);

    // ---------- Song requests ----------
    const addRequest = (email: string, title: string, artist: string, status: string, daysAgo: number, notes: string) => {
      const created = new Date(now.getTime() - daysAgo * 86400000);
      const reviewed = status === "pending" ? null : new Date(created.getTime() + 3600000);
      run("INSERT INTO song_requests (user_id, title, artist, notes, status, created_at, reviewed_at, reviewed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", userIds[email], title, artist, notes, status, iso(created), reviewed ? iso(reviewed) : null, reviewed ? userIds["admin"] : null);
    };
    addRequest("maria@caraoke.ph", "Ikaw", "Yeng Constantino", "added", 8, "Please add for Friday sessions");
    addRequest("maria@caraoke.ph", "Sana", "Up Dharma Down", "approved", 3, "OPM night request");
    addRequest("juan@caraoke.ph", "Ere", "Juan Karlos", "pending", 1, "Very popular lately");
    addRequest("sofia@caraoke.ph", "Multo", "Cup of Joe", "pending", 0.2, "");
    addRequest("paolo@caraoke.ph", "Uhaw", "Dilaw", "rejected", 4, "No licensed karaoke version yet");
    addRequest("kim@caraoke.ph", "Seven", "Jung Kook", "pending", 0.05, "K-Pop night");

    // ---------- Inventory ----------
    for (let i = 0; i < INVENTORY.length; i++) {
      const it = INVENTORY[i];
      const updated = iso(new Date(now.getTime() - (i + 1) * 86400000));
      run("INSERT INTO inventory (name, category, total_qty, available_qty, damaged_qty, status, last_maintenance_at, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", it.name, it.category, it.total_qty, it.available_qty, it.damaged_qty, it.status, i % 3 === 0 ? updated : null, it.notes, updated);
    }

    // ---------- Subscriptions ----------
    const plans = ["basic", "premium", "basic", "free", "premium"];
    const subs = ["maria@caraoke.ph", "juan@caraoke.ph", "ana@caraoke.ph", "mark@caraoke.ph", "kim@caraoke.ph"];
    subs.forEach((email, i) => {
      const started = new Date(now.getTime() - (30 - i * 5) * 86400000);
      const expires = new Date(started.getTime() + 365 * 86400000);
      run("INSERT INTO subscriptions (user_id, plan, status, started_at, expires_at, amount, created_at) VALUES (?, ?, 'active', ?, ?, ?, ?)", userIds[email], plans[i], iso(started), iso(expires), plans[i] === "premium" ? 4999 : 1999, iso(started));
    });

    // ---------- Extra activity ----------
    activity("song_added", "Paper Moon Parade by The Caraoke Demo Ensemble added to queue", new Date(now.getTime() - 2 * 60000), userIds["maria@caraoke.ph"]);
    activity("song_added", "Perfect by Ed Sheeran added to queue", new Date(now.getTime() - 3 * 60000), userIds["juan@caraoke.ph"]);
    activity("user_updated", "Customer profile updated", new Date(now.getTime() - 10 * 60000), userIds["maria@caraoke.ph"]);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
