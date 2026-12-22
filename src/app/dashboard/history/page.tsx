"use client";

import Link from "next/link";
import { useState } from "react";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, EmptyState, ErrorBlock, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { useSing, type ListSong } from "@/components/SongItem";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock, formatDateTime, formatDuration } from "@/lib/format-extra";

type HistoryItem = ListSong & {
  played_at: string;
  duration_played: number;
  room_name: string | null;
  is_favorite: number;
};

type PlaylistLite = { id: number; name: string; songs: ListSong[] };

export default function HistoryPage() {
  const { toast } = useToast();
  const { data, error, loading, refresh, setData } = usePoll<{ items: HistoryItem[]; totals: { total: number; seconds: number } }>("/api/me/history", 8000);
  const { sing, busyId } = useSing(() => refresh());
  const [favBusy, setFavBusy] = useState<number | null>(null);
  const [playlistFor, setPlaylistFor] = useState<HistoryItem | null>(null);
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const playlists = usePoll<{ playlists: PlaylistLite[] }>(playlistFor ? "/api/me/playlists" : null, 15000);

  const items = data?.items ?? [];

  const toggleFavorite = async (item: HistoryItem) => {
    setFavBusy(item.id);
    try {
      const res = await api<{ favorite: boolean; message?: string }>("/api/me/favorites", { method: "POST", body: { songId: item.id, favorite: !item.is_favorite } });
      toast(res.message ?? "Favorites updated.", "success");
      if (data) {
        setData({ ...data, items: data.items.map((it) => (it.id === item.id && it.played_at === item.played_at ? { ...it, is_favorite: res.favorite ? 1 : 0 } : it)) });
      }
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setFavBusy(null);
    }
  };

  const addToPlaylist = async (playlist: PlaylistLite) => {
    if (!playlistFor) return;
    setAddingTo(playlist.id);
    try {
      const res = await api<{ message?: string }>(`/api/me/playlists/${playlist.id}`, { method: "PATCH", body: { action: "add_song", songId: playlistFor.id } });
      toast(res.message ?? "Added to playlist.", "success");
      setPlaylistFor(null);
      playlists.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setAddingTo(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="History"
        subtitle="Songs you finished singing, with date and time. Add old favorites to a playlist or sing them again."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
            <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="search" size={14} /> Find songs</Link>
          </>
        }
      />

      {data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="panel p-4"><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Songs sung</p><p className="mt-1 text-2xl font-extrabold text-white">{data.totals.total}</p></div>
          <div className="panel p-4"><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Time on the mic</p><p className="mt-1 text-2xl font-extrabold text-white">{formatDuration(data.totals.seconds)}</p></div>
          <div className="panel p-4"><p className="text-[0.68rem] font-semibold uppercase text-[0.68rem] tracking-[0.12em] text-[#9a93c4]">Recent songs shown</p><p className="mt-1 text-2xl font-extrabold text-white">{items.length}</p></div>
        </div>
      )}

      {error && !data ? (
        <div className="panel p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
      ) : loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading play history…" /></div>
      ) : items.length === 0 ? (
        <div className="panel p-5">
          <EmptyState icon="history" title="No songs sung yet" text="When a karaoke song finishes, it is saved here with the date and time. Finish your first song to see history.">
            <Link href="/dashboard/sing" className="btn btn-pink btn-sm"><Icon name="mic" size={14} /> Open Now Singing</Link>
            <Link href="/dashboard/search" className="btn btn-ghost btn-sm"><Icon name="search" size={14} /> Search songs</Link>
          </EmptyState>
        </div>
      ) : (
        <section className="panel p-4 sm:p-5">
          <ul className="space-y-2.5">
            {items.map((item, idx) => (
              <li key={`${item.id}-${item.played_at}-${idx}`} className="panel-soft flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
                <Artwork song={item} size={52} rounded="rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{item.title}</p>
                  <p className="truncate text-xs text-pink-200/90">{item.artist}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#8d86b8]">
                    <Icon name="clock" size={11} />
                    <span>{formatDateTime(item.played_at)}</span>
                    {item.room_name && <><span>·</span><span>{item.room_name}</span></>}
                    <span>·</span><span>sang {formatClock(item.duration_played)}</span>
                    {item.genre && <><span>·</span><span>{item.genre}</span></>}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {item.audio_status === "unavailable" && <Badge tone="slate">No licensed audio</Badge>}
                    {item.is_active === 0 && <Badge tone="red">No longer in library</Badge>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    className={`icon-btn ${item.is_favorite ? "border-pink-400/50 text-pink-300" : ""}`}
                    disabled={favBusy === item.id}
                    onClick={() => toggleFavorite(item)}
                    title={item.is_favorite ? "Remove from favorites" : "Add to favorites"}
                    aria-label={item.is_favorite ? "Remove from favorites" : "Add to favorites"}
                  >
                    {favBusy === item.id ? <Spinner size={14} /> : <Icon name="heart" size={16} className={item.is_favorite ? "fill-current" : ""} />}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPlaylistFor(item)}>
                    <Icon name="playlist" size={14} /> Playlist
                  </button>
                  <button type="button" className="btn btn-pink btn-sm" disabled={busyId === item.id || item.is_active === 0} onClick={() => sing(item)} title={item.is_active === 0 ? "This song is no longer in the library" : "Add to your room queue"}>
                    {busyId === item.id ? <Spinner size={13} /> : <Icon name="mic" size={14} />} Sing again
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal
        open={Boolean(playlistFor)}
        onClose={() => setPlaylistFor(null)}
        title="Add to playlist"
        subtitle={playlistFor ? `"${playlistFor.title}" by ${playlistFor.artist}` : undefined}
        maxWidth="max-w-md"
      >
        {playlists.loading && !playlists.data ? (
          <LoadingBlock label="Loading playlists…" />
        ) : playlists.error && !playlists.data ? (
          <ErrorBlock message={playlists.error} onRetry={() => playlists.refresh()} />
        ) : (playlists.data?.playlists ?? []).length === 0 ? (
          <EmptyState icon="playlist" title="No playlists yet" text="Create a playlist first, then come back to add this song.">
            <Link href="/dashboard/playlists" className="btn btn-primary btn-sm"><Icon name="plus" size={14} /> Go to My Playlist</Link>
          </EmptyState>
        ) : (
          <ul className="space-y-1.5">
            {playlists.data!.playlists.map((pl) => {
              const already = playlists.data!.playlists.find((p) => p.id === pl.id)?.songs.some((s) => s.id === playlistFor?.id);
              return (
                <li key={pl.id} className="flex items-center gap-2.5 rounded-xl border border-violet-400/10 bg-black/20 p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon name="playlist" size={15} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{pl.name}</p>
                    <p className="text-[10px] text-[#8d86b8]">{pl.songs.length} song{pl.songs.length === 1 ? "" : "s"}</p>
                  </div>
                  {already ? (
                    <span className="badge badge-green shrink-0"><Icon name="check" size={11} /> Already added</span>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm shrink-0" disabled={addingTo !== null} onClick={() => addToPlaylist(pl)}>
                      {addingTo === pl.id ? <Spinner size={13} /> : <Icon name="plus" size={13} />} Add
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Modal>
    </div>
  );
}
