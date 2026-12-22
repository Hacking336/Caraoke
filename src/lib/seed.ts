import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { hashPassword } from "./password";
import { DEFAULT_SETTINGS } from "./settings-defaults";
import { addDaysStr, manilaDateStr, manilaToday, manilaToUtc } from "./time";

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

// Metadata-only library entries. Audio and lyrics are NOT provided for these tracks:
// they wait for licensed audio from an authorized karaoke content provider.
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

const ROOMS = [
  { name: "Room 101", capacity: 10, hourly_rate: 800, status: "occupied", description: "Premium neon suite with 65-inch screen" },
  { name: "Room 102", capacity: 6, hourly_rate: 500, status: "available", description: "Cozy booth for small groups" },
  { name: "Room 103", capacity: 8, hourly_rate: 600, status: "available", description: "Standard karaoke room" },
  { name: "Room 104", capacity: 12, hourly_rate: 900, status: "available", description: "Party room with stage lights" },
  { name: "Room 105", capacity: 8, hourly_rate: 650, status: "occupied", description: "Balcony-facing room" },
  { name: "Room 106", capacity: 4, hourly_rate: 400, status: "available", description: "Intimate duet room" },
  { name: "Room 201", capacity: 14, hourly_rate: 1200, status: "available", description: "VIP hall with surround sound" },
  { name: "Room 202", capacity: 10, hourly_rate: 850, status: "reserved", description: "Corner suite with lounge seats" },
  { name: "Room 203", capacity: 8, hourly_rate: 650, status: "occupied", description: "Signature purple room" },
  { name: "Room 204", capacity: 6, hourly_rate: 500, status: "maintenance", description: "Microphone wiring under repair" },
  { name: "Room 205", capacity: 8, hourly_rate: 600, status: "available", description: "Standard karaoke room" },
  { name: "Room 206", capacity: 10, hourly_rate: 750, status: "occupied", description: "Panoramic city-view room" },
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
  { name: "Karaoke Touchscreen Kiosk", category: "Kiosk", total_qty: 12, available_qty: 11, damaged_qty: 0, status: "active", notes: "One unit in Room 204 for rewiring" },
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

    // ---------- Rooms ----------
    const roomIds: Record<string, number> = {};
    const roomRates: Record<string, number> = {};
    for (const r of ROOMS) {
      run("INSERT INTO rooms (name, capacity, hourly_rate, status, is_active, description, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)", r.name, r.capacity, r.hourly_rate, r.status, r.description, iso(new Date(now.getTime() - 365 * 86400000)));
      roomIds[r.name] = lastId();
      roomRates[r.name] = r.hourly_rate;
    }
    const roomNames = ROOMS.map((r) => r.name);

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
    const activity = (type: string, message: string, createdAt: Date | string, roomId: number | null = null, userId: number | null = null) => {
      run("INSERT INTO activity_logs (type, message, room_id, user_id, is_demo, created_at) VALUES (?, ?, ?, ?, 1, ?)", type, message, roomId, userId, typeof createdAt === "string" ? createdAt : iso(createdAt));
    };

    // ---------- Past payments (older than 60 days) for yearly/monthly revenue ----------
    const oldStart = "2025-01-01";
    const detailedStart = addDaysStr(today, -60);
    let dayCursor = oldStart;
    let guard = 0;
    while (dayCursor < detailedStart && guard < 2000) {
      guard++;
      const [y, m, d] = dayCursor.split("-").map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const isWeekend = dow === 5 || dow === 6 || dow === 0;
      const count = Math.floor(rng() * 4) + (isWeekend ? 5 : 3); // 3-6 weekday, 5-8 weekend
      for (let i = 0; i < count; i++) {
        const roomName = pick(roomNames);
        const rate = roomRates[roomName];
        const hours = 1 + Math.floor(rng() * 3);
        const amount = rate * hours + pick([0, 0, 50, 100]);
        const hour = 11 + Math.floor(rng() * 12);
        const minute = Math.floor(rng() * 60);
        const paidAt = new Date(manilaToUtc(dayCursor, `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`).getTime());
        const customerEmail = pick(CUSTOMERS).email;
        const method = pick(["cash", "cash", "cash", "gcash", "gcash", "maya", "card"]);
        const prev = new Date(paidAt.getTime() - hours * 3600000 - 10 * 60000);
        run("INSERT INTO karaoke_sessions (room_id, customer_id, guest_count, started_at, ended_at, status, is_demo) VALUES (?, ?, ?, ?, ?, 'completed', 1)", roomIds[roomName], userIds[customerEmail], 2 + Math.floor(rng() * 5), iso(prev), iso(paidAt));
        const sessionId = lastId();
        run("INSERT INTO payments (session_id, customer_id, room_id, amount, method, status, note, is_demo, paid_at, created_at) VALUES (?, ?, ?, ?, ?, 'completed', ?, 1, ?, ?)", sessionId, userIds[customerEmail], roomIds[roomName], amount, method, `${hours}h walk-in session`, iso(paidAt), iso(paidAt));
      }
      dayCursor = addDaysStr(dayCursor, 1);
    }

    // ---------- Detailed sessions, payments and play history for last 60 days (excluding today) ----------
    for (let offset = 60; offset >= 1; offset--) {
      const dateStr = addDaysStr(today, -offset);
      const [y, m, d] = dateStr.split("-").map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const isWeekend = dow === 5 || dow === 6 || dow === 0;
      const count = Math.floor(rng() * 3) + (isWeekend ? 4 : 3);
      for (let i = 0; i < count; i++) {
        const roomName = pick(roomNames);
        const rate = roomRates[roomName];
        const hours = 1 + Math.floor(rng() * 3);
        const startHour = 12 + Math.floor(rng() * 9);
        const startMin = Math.floor(rng() * 60);
        const startAt = manilaToUtc(dateStr, `${String(startHour).padStart(2, "0")}:${String(startMin).padStart(2, "0")}`);
        const endAt = new Date(startAt.getTime() + hours * 3600000 + Math.floor(rng() * 15) * 60000);
        if (endAt.getTime() > now.getTime()) continue;
        const customerEmail = pick(CUSTOMERS).email;
        const guests = 2 + Math.floor(rng() * 5);
        run("INSERT INTO karaoke_sessions (room_id, customer_id, guest_count, started_at, ended_at, status, is_demo) VALUES (?, ?, ?, ?, ?, 'completed', 1)", roomIds[roomName], userIds[customerEmail], guests, iso(startAt), iso(endAt));
        const sessionId = lastId();
        const amount = rate * hours + pick([0, 0, 50, 100]);
        const method = pick(["cash", "cash", "gcash", "gcash", "maya", "card"]);
        run("INSERT INTO payments (session_id, customer_id, room_id, amount, method, status, note, is_demo, paid_at, created_at) VALUES (?, ?, ?, ?, ?, 'completed', ?, 1, ?, ?)", sessionId, userIds[customerEmail], roomIds[roomName], amount, method, `${hours}h session`, iso(endAt), iso(endAt));

        const plays = 2 + Math.floor(rng() * 4);
        for (let p = 0; p < plays; p++) {
          const sw = weightedSong();
          const playedAt = new Date(startAt.getTime() + ((p + 1) / (plays + 1)) * (endAt.getTime() - startAt.getTime()));
          const dur = Math.min(sw.duration, 30 + Math.floor(rng() * 120));
          run("INSERT INTO play_history (user_id, song_id, room_id, session_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, ?, ?, 1)", userIds[customerEmail], sw.id, roomIds[roomName], sessionId, iso(playedAt), dur);
        }
      }
    }

    // ---------- Today: completed sessions earlier today ----------
    const todayCompleted = [
      { room: "Room 102", email: "luis@caraoke.ph", start: "11:05", hours: 1, method: "cash", guests: 4 },
      { room: "Room 103", email: "sofia@caraoke.ph", start: "12:20", hours: 1, method: "gcash", guests: 5 },
      { room: "Room 106", email: "paolo@caraoke.ph", start: "13:10", hours: 1, method: "maya", guests: 3 },
      { room: "Room 104", email: "ryan@caraoke.ph", start: "14:00", hours: 2, method: "card", guests: 9 },
      { room: "Room 201", email: "kim@caraoke.ph", start: "15:15", hours: 1, method: "gcash", guests: 11 },
    ];
    for (const s of todayCompleted) {
      const startAt = manilaToUtc(today, s.start);
      const endAt = new Date(startAt.getTime() + s.hours * 3600000 + 8 * 60000);
      const endIso = iso(endAt);
      run("INSERT INTO karaoke_sessions (room_id, customer_id, guest_count, started_at, ended_at, status, is_demo) VALUES (?, ?, ?, ?, ?, 'completed', 1)", roomIds[s.room], userIds[s.email], s.guests, iso(startAt), endIso);
      const sessionId = lastId();
      const amount = roomRates[s.room] * s.hours;
      run("INSERT INTO payments (session_id, customer_id, room_id, amount, method, status, note, is_demo, paid_at, created_at) VALUES (?, ?, ?, ?, ?, 'completed', ?, 1, ?, ?)", sessionId, userIds[s.email], roomIds[s.room], amount, s.method, `${s.hours}h walk-in session`, endIso, endIso);
      activity("check_in", `Customer checked in: ${CUSTOMERS.find((c) => c.email === s.email)?.name} · ${s.room}`, iso(startAt), roomIds[s.room], userIds[s.email]);
      const plays = 2 + Math.floor(rng() * 2);
      for (let p = 0; p < plays; p++) {
        const key = demoPlayable[Math.floor(rng() * demoPlayable.length)];
        const sid = songIds[key];
        const sw = songWeights.find((x) => x.id === sid)!;
        const playedAt = new Date(startAt.getTime() + ((p + 1) / (plays + 1)) * (endAt.getTime() - startAt.getTime()));
        run("INSERT INTO play_history (user_id, song_id, room_id, session_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, ?, ?, 1)", userIds[s.email], sid, roomIds[s.room], sessionId, iso(playedAt), sw.duration);
        activity("song_played", `${DEMO_SONGS.find((d) => d.key === key)?.title} by ${DEMO_SONGS.find((d) => d.key === key)?.artist} finished playing`, playedAt, roomIds[s.room], userIds[s.email]);
      }
      activity("payment_received", `Payment received: ₱${amount.toLocaleString("en-PH")} (${s.method}) · ${s.room}`, endIso, roomIds[s.room], userIds[s.email]);
      activity("room_checked_out", `${s.room} checked out and marked available`, endIso, roomIds[s.room], userIds[s.email]);
    }

    // ---------- Today: active sessions with queues ----------
    type ActiveSeed = {
      room: string;
      email: string;
      startedMinutesAgo: number;
      plannedHours: number;
      guests: number;
      current: string;
      currentPosition: number;
      pending: { key: string; minutesAgo: number }[];
    };
    const activeSeeds: ActiveSeed[] = [
      {
        room: "Room 101", email: "maria@caraoke.ph", startedMinutesAgo: 42, plannedHours: 2, guests: 6,
        current: "lilac-lanterns", currentPosition: 6,
        pending: [{ key: "neon-harbor", minutesAgo: 8 }, { key: "midnight-jeepney", minutesAgo: 6 }, { key: "Tadhana", minutesAgo: 4 }, { key: "paper-moon-parade", minutesAgo: 2 }],
      },
      {
        room: "Room 105", email: "juan@caraoke.ph", startedMinutesAgo: 25, plannedHours: 3, guests: 4,
        current: "neon-harbor", currentPosition: 9,
        pending: [{ key: "paper-moon-parade", minutesAgo: 5 }, { key: "Perfect", minutesAgo: 3 }],
      },
      {
        room: "Room 203", email: "ana@caraoke.ph", startedMinutesAgo: 55, plannedHours: 2, guests: 7,
        current: "tahan-na-umaga-na", currentPosition: 4,
        pending: [{ key: "midnight-jeepney", minutesAgo: 3 }],
      },
      {
        room: "Room 206", email: "mark@caraoke.ph", startedMinutesAgo: 13, plannedHours: 2, guests: 5,
        current: "harbor-lights-instrumental", currentPosition: 2,
        pending: [{ key: "tahan-na-umaga-na", minutesAgo: 2 }],
      },
    ];

    for (const a of activeSeeds) {
      const startedAt = new Date(now.getTime() - a.startedMinutesAgo * 60000);
      const plannedEnd = new Date(startedAt.getTime() + a.plannedHours * 3600000);
      run("INSERT INTO karaoke_sessions (room_id, customer_id, guest_count, started_at, planned_end_at, status, is_demo) VALUES (?, ?, ?, ?, ?, 'active', 1)", roomIds[a.room], userIds[a.email], a.guests, iso(startedAt), iso(plannedEnd));
      const sessionId = lastId();
      activity("check_in", `Customer checked in: ${CUSTOMERS.find((c) => c.email === a.email)?.name} · ${a.room}`, startedAt, roomIds[a.room], userIds[a.email]);

      // one completed song earlier in the session
      const earlierKey = demoPlayable[(demoPlayable.indexOf(a.current) + 2) % demoPlayable.length];
      const earlierSongId = songIds[earlierKey];
      const earlierSong = DEMO_SONGS.find((d) => d.key === earlierKey)!;
      const earlierEnd = new Date(now.getTime() - 6 * 60000);
      const earlierStart = new Date(earlierEnd.getTime() - earlierSong.duration * 1000);
      run(
        `INSERT INTO song_queue (session_id, room_id, song_id, requested_by, position, status, created_at, started_at, ended_at, playback_position, playback_state, playback_updated_at)
         VALUES (?, ?, ?, ?, 0, 'completed', ?, ?, ?, ?, 'stopped', ?)`,
        sessionId, roomIds[a.room], earlierSongId, userIds[a.email], iso(earlierStart), iso(earlierStart), iso(earlierEnd), earlierSong.duration, iso(earlierEnd)
      );
      run("INSERT INTO play_history (user_id, song_id, room_id, session_id, played_at, duration_played, is_demo) VALUES (?, ?, ?, ?, ?, ?, 1)", userIds[a.email], earlierSongId, roomIds[a.room], sessionId, iso(earlierEnd), earlierSong.duration);
      activity("song_played", `${earlierSong.title} by ${earlierSong.artist} finished playing`, earlierEnd, roomIds[a.room], userIds[a.email]);

      // current playing entry (server-side playback state advances so both dashboards agree)
      const curKey = a.current;
      const curSong = DEMO_SONGS.find((d) => d.key === curKey)!;
      const curQueueStart = new Date(now.getTime() - (a.currentPosition + 3) * 1000);
      run(
        `INSERT INTO song_queue (session_id, room_id, song_id, requested_by, position, status, created_at, started_at, playback_position, playback_state, playback_updated_at)
         VALUES (?, ?, ?, ?, 0, 'playing', ?, ?, ?, 'playing', ?)`,
        sessionId, roomIds[a.room], songIds[curKey], userIds[a.email], iso(curQueueStart), iso(curQueueStart), a.currentPosition, iso(now)
      );
      // pending entries
      let pos = 1;
      for (const p of a.pending) {
        const createdAt = new Date(now.getTime() - p.minutesAgo * 60000);
        run(
          `INSERT INTO song_queue (session_id, room_id, song_id, requested_by, position, status, created_at, playback_state)
           VALUES (?, ?, ?, ?, ?, 'pending', ?, 'stopped')`,
          sessionId, roomIds[a.room], songIds[p.key], userIds[a.email], pos++, iso(createdAt)
        );
      }
      void curSong;
      void curQueueStart;
    }

    // ---------- Reservations ----------
    const addReservation = (email: string, room: string, date: string, start: string, end: string, guests: number, status: string, paymentStatus: string, notes: string, createdAt: Date) => {
      run("INSERT INTO reservations (customer_id, room_id, date, start_time, end_time, guests, status, payment_status, notes, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)", userIds[email], roomIds[room], date, start, end, guests, status, paymentStatus, notes, iso(createdAt));
      return lastId();
    };
    addReservation("kim@caraoke.ph", "Room 202", today, "19:00", "21:00", 8, "approved", "unpaid", "Birthday celebration", new Date(now.getTime() - 2 * 86400000));
    activity("room_reserved", "Room 202 reserved for Kimberly Tan · 7:00 PM – 9:00 PM", new Date(now.getTime() - 2 * 86400000), roomIds["Room 202"], userIds["kim@caraoke.ph"]);
    addReservation("luis@caraoke.ph", "Room 102", addDaysStr(today, 1), "19:00", "21:00", 6, "pending", "unpaid", "Team dinner after", new Date(now.getTime() - 4 * 3600000));
    activity("reservation_created", `Reservation request from Luis Gabriel Mendoza · Room 102 on ${addDaysStr(today, 1)}`, new Date(now.getTime() - 4 * 3600000), roomIds["Room 102"], userIds["luis@caraoke.ph"]);
    addReservation("sofia@caraoke.ph", "Room 101", addDaysStr(today, 2), "20:00", "22:00", 9, "approved", "unpaid", "College reunion", new Date(now.getTime() - 1 * 86400000));
    addReservation("paolo@caraoke.ph", "Room 103", addDaysStr(today, 2), "18:00", "20:00", 5, "pending", "unpaid", "", new Date(now.getTime() - 5 * 3600000));
    addReservation("ryan@caraoke.ph", "Room 105", addDaysStr(today, 3), "18:00", "21:00", 8, "approved", "unpaid", "Family night", new Date(now.getTime() - 2 * 86400000));
    addReservation("maria@caraoke.ph", "Room 201", addDaysStr(today, 5), "19:00", "22:00", 12, "pending", "unpaid", "Company outing", new Date(now.getTime() - 3 * 3600000));
    addReservation("juan@caraoke.ph", "Room 104", addDaysStr(today, 4), "17:00", "19:00", 10, "rejected", "unpaid", "Overlaps with private event", new Date(now.getTime() - 2 * 86400000));
    const pastDone = addReservation("ana@caraoke.ph", "Room 206", addDaysStr(today, -2), "19:00", "21:00", 7, "completed", "paid", "Pre-birthday party", new Date(now.getTime() - 5 * 86400000));
    run("INSERT INTO payments (reservation_id, customer_id, room_id, amount, method, status, note, is_demo, paid_at, created_at) VALUES (?, ?, ?, ?, 'gcash', 'completed', 'Reservation payment', 1, ?, ?)", pastDone, userIds["ana@caraoke.ph"], roomIds["Room 206"], 1500, iso(new Date(now.getTime() - 2 * 86400000 - 10 * 3600000)), iso(new Date(now.getTime() - 2 * 86400000 - 10 * 3600000)));
    addReservation("mark@caraoke.ph", "Room 202", addDaysStr(today, -3), "20:00", "22:00", 6, "cancelled", "unpaid", "Customer cancelled", new Date(now.getTime() - 6 * 86400000));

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

    // ---------- Chat messages ----------
    const addChat = (room: string, email: string, message: string, minutesAgo: number) => {
      run("INSERT INTO chat_messages (room_id, user_id, message, is_demo, created_at) VALUES (?, ?, ?, 1, ?)", roomIds[room], userIds[email], message, iso(new Date(now.getTime() - minutesAgo * 60000)));
    };
    addChat("Room 101", "maria@caraoke.ph", "Ang ganda ng kanta! Sino may gusto ng next?", 9);
    addChat("Room 101", "maria@caraoke.ph", "Lilac Lanterns is my favorite here.", 5);
    addChat("Room 101", "maria@caraoke.ph", "Please add Neon Harbor next!", 3);
    addChat("Room 105", "juan@caraoke.ph", "Sound check, okay ang mic?", 12);
    addChat("Room 105", "juan@caraoke.ph", "Neon Harbor on repeat!", 6);
    addChat("Room 203", "ana@caraoke.ph", "Tahan Na, Umaga Na — hugot time.", 4);

    // ---------- Inventory ----------
    for (let i = 0; i < INVENTORY.length; i++) {
      const it = INVENTORY[i];
      const updated = iso(new Date(now.getTime() - (i + 1) * 86400000));
      run("INSERT INTO inventory (name, category, total_qty, available_qty, damaged_qty, status, last_maintenance_at, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", it.name, it.category, it.total_qty, it.available_qty, it.damaged_qty, it.status, i % 3 === 0 ? updated : null, it.notes, updated);
    }
    activity("maintenance", "Room 204 set to maintenance — microphone wiring repair", new Date(now.getTime() - 180 * 60000), roomIds["Room 204"], null);

    // ---------- Extra activity: upcoming/queue events ----------
    activity("song_added", "Paper Moon Parade by The Caraoke Demo Ensemble added to queue", new Date(now.getTime() - 2 * 60000), roomIds["Room 101"], userIds["maria@caraoke.ph"]);
    activity("song_added", "Perfect by Ed Sheeran added to queue", new Date(now.getTime() - 3 * 60000), roomIds["Room 105"], userIds["juan@caraoke.ph"]);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  void manilaDateStr;
}
