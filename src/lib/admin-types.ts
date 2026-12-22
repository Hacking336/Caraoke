import type { RevenueData } from "@/components/Charts";

export type AdminRoom = {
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

export type UpcomingQueueItem = {
  queueId: number;
  sessionId: number;
  roomId: number;
  roomName: string;
  position: number;
  createdAt: string;
  requestedByName: string;
  songId: number;
  title: string;
  artist: string;
  duration_seconds: number;
  audio_status: string;
  status: string;
};

export type PopularSong = {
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
};

export type ActivityItem = {
  id: number;
  type: string;
  message: string;
  room_id: number | null;
  user_id: number | null;
  is_demo: number;
  created_at: string;
  room_name: string | null;
};

export type NowPlayingCurrent = {
  queueId: number;
  songId: number;
  title: string;
  artist: string;
  duration_seconds: number;
  position: number;
  state: string;
  requestedByName: string;
  audio_status: string;
};

export type NowPlayingSession = {
  sessionId: number;
  roomId: number;
  roomName: string;
  customerId: number;
  customerName: string;
  guestCount: number;
  startedAt: string;
  plannedEndAt: string | null;
  current: NowPlayingCurrent | null;
  queue: UpcomingQueueItem[];
  queueCount: number;
};

export type OverviewStats = {
  activeRooms: number;
  totalRooms: number;
  songsToday: number;
  songsYesterday: number;
  customersToday: number;
  customersYesterday: number;
  revenueToday: number;
  revenueYesterday: number;
  pendingReservations: number;
  pendingRequests: number;
  activeSessions: number;
  queuedSongs: number;
  today: string;
};

export type OverviewData = {
  serverNow: string;
  stats: OverviewStats;
  revenue: RevenueData;
  rooms: AdminRoom[];
  queue: UpcomingQueueItem[];
  popular: PopularSong[];
  activity: ActivityItem[];
  nowPlaying: NowPlayingSession[];
};

export type QueueSong = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  genre: string;
  language: string;
  duration_seconds: number;
  artwork_url: string | null;
  has_artwork: number;
  audio_url: string | null;
  guide_audio_url: string | null;
  audio_status: string;
  audio_source: string | null;
  lyrics_source: string | null;
  is_demo: number;
  is_active: number;
  created_at: string;
};

export type QueueAdminData = {
  sessions: { id: number; roomId: number; roomName: string; customerId: number; customerName: string; startedAt: string; guestCount: number }[];
  session: { id: number; roomId: number; roomName: string; customerId: number; customerName: string; startedAt: string; guestCount: number } | null;
  current: null | {
    queueId: number;
    requestedBy: number;
    requestedByName: string;
    startedAt: string | null;
    playback: { state: string; position: number };
    song: QueueSong;
    hasLyrics: boolean;
  };
  pending: { queueId: number; position: number; requestedBy: number; requestedByName: string; createdAt: string; song: QueueSong }[];
};

export type ReservationAdmin = {
  id: number;
  customer_id: number;
  room_id: number;
  date: string;
  start_time: string;
  end_time: string;
  guests: number;
  status: string;
  payment_status: string;
  notes: string | null;
  created_at: string;
  customer_name: string;
  customer_email: string;
  room_name: string;
  room_rate: number;
  paid_amount: number;
  active_session_id: number | null;
};
