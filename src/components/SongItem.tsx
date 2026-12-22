"use client";

import { useState } from "react";
import Link from "next/link";
import { Artwork } from "./Artwork";
import { Icon } from "./Icon";
import { Badge, Spinner } from "./ui";
import { useToast } from "./Toast";
import { api, errorMessage } from "@/lib/client";
import { formatClock } from "@/lib/time";

export type ListSong = {
  id: number;
  title: string;
  artist: string;
  album?: string | null;
  genre?: string;
  language?: string;
  duration_seconds: number;
  artwork_url?: string | null;
  has_artwork?: number | boolean;
  audio_status?: string;
  is_favorite?: number;
  has_lyrics?: number;
  play_count?: number;
  is_active?: number;
};

export function SongItem({
  song,
  onSing,
  singBusy,
  onFavoriteChanged,
  actions,
  subtitle,
  playlistSource,
}: {
  song: ListSong;
  onSing?: (song: ListSong) => void;
  singBusy?: boolean;
  onFavoriteChanged?: (songId: number, favorite: boolean) => void;
  actions?: React.ReactNode;
  subtitle?: React.ReactNode;
  playlistSource?: string;
}) {
  const { toast } = useToast();
  const [favBusy, setFavBusy] = useState(false);
  const [fav, setFav] = useState(Boolean(song.is_favorite));
  const inactive = song.is_active === 0;

  const toggleFavorite = async () => {
    setFavBusy(true);
    try {
      const res = await api<{ favorite: boolean; message?: string }>("/api/me/favorites", { method: "POST", body: { songId: song.id, favorite: !fav } });
      setFav(res.favorite);
      toast(res.message ?? "Favorites updated.", "success");
      onFavoriteChanged?.(song.id, res.favorite);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setFavBusy(false);
    }
  };

  return (
    <div className="panel-soft flex flex-wrap items-center gap-3 p-3 transition hover:border-violet-400/30 sm:flex-nowrap">
      <Artwork song={song} size={52} rounded="rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-white">{song.title}</p>
        <p className="truncate text-xs text-pink-200/90">{song.artist}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#8d86b8]">
          <span>{formatClock(song.duration_seconds)}</span>
          {song.genre && <><span>·</span><span>{song.genre}</span></>}
          {song.language && <><span>·</span><span>{song.language}</span></>}
          {song.album && <><span className="hidden sm:inline">·</span><span className="hidden sm:inline truncate max-w-[160px]">{song.album}</span></>}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {song.audio_status === "unavailable" ? (
            <Badge tone="slate">No licensed audio</Badge>
          ) : song.audio_status === "demo" ? (
            <Badge tone="purple">Original demo track</Badge>
          ) : song.audio_status === "licensed" ? (
            <Badge tone="green">Licensed audio</Badge>
          ) : null}
          {song.has_lyrics ? <Badge tone="blue">Synced lyrics</Badge> : song.audio_status !== "unavailable" ? <Badge tone="slate">No lyrics</Badge> : null}
          {inactive && <Badge tone="red">Inactive</Badge>}
          {playlistSource && <Badge tone="purple">{playlistSource}</Badge>}
          {subtitle}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          className={`icon-btn ${fav ? "border-pink-400/50 text-pink-300" : ""}`}
          onClick={toggleFavorite}
          disabled={favBusy}
          title={fav ? "Remove from favorites" : "Add to favorites"}
          aria-label={fav ? `Remove ${song.title} from favorites` : `Add ${song.title} to favorites`}
        >
          {favBusy ? <Spinner size={14} /> : <Icon name="heart" size={16} className={fav ? "fill-current" : ""} />}
        </button>
        {onSing && (
          <button type="button" className="btn btn-pink btn-sm" onClick={() => onSing(song)} disabled={singBusy || inactive} title={inactive ? "This song is inactive" : "Add to your room queue"}>
            {singBusy ? <Spinner size={13} /> : <Icon name="mic" size={14} />} Sing
          </button>
        )}
        {actions}
      </div>
    </div>
  );
}

export function useSing(onDone?: () => void) {
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const sing = async (song: { id: number }) => {
    setBusyId(song.id);
    try {
      const res = await api<{ message?: string }>("/api/me/queue", { method: "POST", body: { songId: song.id } });
      toast(res.message ?? "Added to your queue.", "success");
      onDone?.();
      return true;
    } catch (err) {
      toast(errorMessage(err), "error");
      return false;
    } finally {
      setBusyId(null);
    }
  };
  return { sing, busyId };
}

export function NoRoomNote() {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-[#9a93c4]">
      <Icon name="info" size={14} className="text-violet-300" />
      Singing adds the song to your room queue. No room yet?
      <Link href="/dashboard/room" className="font-semibold text-violet-300 underline-offset-2 hover:underline">Start a session in Room Info</Link>
    </p>
  );
}
