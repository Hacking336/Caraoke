import type { RevenueData } from "@/components/Charts";

export type ActiveUser = {
  userId: number;
  name: string;
  currentSong: string | null;
  artist: string | null;
  startedAt: string | null;
  deviceType: string | null;
};

export type UpcomingQueueItem = {
  queueId: number;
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
  user_id: number | null;
  is_demo: number;
  created_at: string;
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
  customerId: number;
  customerName: string;
  startedAt: string;
  current: NowPlayingCurrent | null;
  queue: UpcomingQueueItem[];
  queueCount: number;
};

export type OverviewStats = {
  activeUsers: number;
  totalUsers: number;
  songsPlayedToday: number;
  songsYesterday: number;
  registeredUsers: number;
  revenueToday: number;
  revenueYesterday: number;
  pendingRequests: number;
  activeUsersOnline: number;
  queuedSongs: number;
  today: string;
};

export type OverviewData = {
  serverNow: string;
  stats: OverviewStats;
  revenue: RevenueData;
  // Rooms removed - replaced by user activity sections
  queue: UpcomingQueueItem[];
  popular: PopularSong[];
  activity: ActivityItem[];
  nowPlaying: NowPlayingSession[];
};

/** Song data visible in queue/playlists. */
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

/** Admin queue data now shows platform-wide pending requests per user. */
export type QueueAdminData = {
  users: { id: number; name: string }[];
  user: { id: number; name: string } | null;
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
