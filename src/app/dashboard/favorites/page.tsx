"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { NoRoomNote, SongItem, useSing, type ListSong } from "@/components/SongItem";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/ui";
import { usePoll } from "@/lib/client";

export default function FavoritesPage() {
  const { data, error, loading, refresh, setData } = usePoll<{ songs: ListSong[] }>("/api/me/favorites", 8000);
  const { sing, busyId } = useSing(() => refresh());
  const songs = data?.songs ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Favorites"
        subtitle="Songs you saved for quick access. Press Sing to add a favorite to your room queue."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
            <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="search" size={14} /> Find more songs</Link>
          </>
        }
      />

      {error && !data ? (
        <div className="panel p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
      ) : loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading favorites…" /></div>
      ) : songs.length === 0 ? (
        <div className="panel p-5">
          <EmptyState icon="heart" title="No favorites yet" text="Tap the heart on any song in Search Songs to save it here.">
            <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="search" size={14} /> Browse songs</Link>
          </EmptyState>
        </div>
      ) : (
        <section className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[0.95rem] font-bold text-white">{songs.length} favorite song{songs.length === 1 ? "" : "s"}</h2>
            <NoRoomNote />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {songs.map((song) => (
              <SongItem
                key={song.id}
                song={song}
                onSing={sing}
                singBusy={busyId === song.id}
                onFavoriteChanged={(songId, favorite) => {
                  if (!favorite && data) setData({ songs: data.songs.filter((s) => s.id !== songId) });
                }}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
