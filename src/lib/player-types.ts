export type PlayerSong = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  genre: string;
  language: string;
  duration_seconds: number;
  artwork_url: string | null;
  has_artwork: number | boolean;
  audio_url: string | null;
  guide_audio_url: string | null;
  audio_status: "demo" | "licensed" | "unavailable";
  audio_source: string | null;
  lyrics_source: string | null;
  is_demo: number;
  is_active: number;
};

export type LyricsLine = {
  start: number;
  end: number;
  text: string;
  words?: { start: number; end: number; text: string }[];
};

export type PlayerLyrics = {
  provider: string;
  is_synced: number;
  timing: { lines: LyricsLine[] };
};

export type PlayerCurrent = {
  queueId: number;
  song: PlayerSong;
  lyrics: PlayerLyrics | null;
  playback: { state: string; position: number };
  startedAt: string | null;
  requestedBy: number;
  requestedByName: string;
};

export type PlayerQueueItem = {
  queueId: number;
  position: number;
  songId: number;
  requestedBy: number;
  requestedByName: string;
  createdAt: string;
  song: PlayerSong;
};

export type PlayerRoom = {
  id: number;
  name: string;
  capacity: number;
  hourly_rate: number;
  status: string;
  is_active: number;
  description: string | null;
};

export type PlayerReservation = {
  id: number;
  room_id: number;
  date: string;
  start_time: string;
  end_time: string;
  guests: number;
  status: string;
  payment_status: string;
  notes: string | null;
};

export type PlayerSession = {
  id: number;
  room_id: number;
  customer_id: number;
  reservation_id: number | null;
  guest_count: number;
  started_at: string;
  ended_at: string | null;
  planned_end_at: string | null;
  status: string;
};

export type PlayerData = {
  serverNow: string;
  state: "active" | "reserved" | "none";
  room: PlayerRoom | null;
  reservation: PlayerReservation | null;
  session: PlayerSession | null;
  current: PlayerCurrent | null;
  queue: PlayerQueueItem[];
  prefs?: { allow_customer_skip: boolean; auto_advance_queue: boolean; queue_max_per_session: number };
};
