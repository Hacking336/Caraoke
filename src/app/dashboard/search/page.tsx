"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { NoRoomNote, SongItem, useSing, type ListSong } from "@/components/SongItem";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Spinner } from "@/components/ui";
import { api, useDebounced, usePoll } from "@/lib/client";
import { formatClock } from "@/lib/time";

type SearchData = {
  songs: ListSong[];
  popular: ListSong[];
  recent: ListSong[];
  recommended: ListSong[];
  genres: string[];
  languages: string[];
  recommendedGenre: string;
};

export default function SearchSongsPage() {
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("All");
  const [language, setLanguage] = useState("All");
  const [sort, setSort] = useState("title");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const debouncedQ = useDebounced(q, 250);
  const suggestionQ = useDebounced(q, 200);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const params = new URLSearchParams();
  if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
  if (genre !== "All") params.set("genre", genre);
  if (language !== "All") params.set("language", language);
  params.set("sort", sort);
  const { data, error, loading, refresh, setData } = usePoll<SearchData>(`/api/me/songs?${params.toString()}`, 10000);

  const suggestUrl = suggestOpen && suggestionQ.trim() ? `/api/me/songs?q=${encodeURIComponent(suggestionQ.trim())}&limit=6` : null;
  const suggestions = usePoll<SearchData>(suggestUrl, 15000);

  const { sing, busyId } = useSing(() => refresh());

  const onFavoriteChanged = (songId: number, favorite: boolean) => {
    if (!data) return;
    const patch = (list: ListSong[]) => list.map((s) => (s.id === songId ? { ...s, is_favorite: favorite ? 1 : 0 } : s));
    setData({ ...data, songs: patch(data.songs), popular: patch(data.popular), recent: patch(data.recent), recommended: patch(data.recommended) });
  };

  const filtered = Boolean(debouncedQ.trim() || genre !== "All" || language !== "All" || sort !== "title");
  const showDiscovery = !debouncedQ.trim() && genre === "All" && language === "All";
  const clearAll = () => {
    setQ("");
    setGenre("All");
    setLanguage("All");
    setSort("title");
  };

  const pickSuggestion = (title: string) => {
    setQ(title);
    setSuggestOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Search Songs" subtitle="Find a song by title, artist or album, then press Sing to add it to your room queue." />

      {/* Search bar */}
      <section className="panel p-4 sm:p-5">
        <div className="relative">
          <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8d86b8]" />
          <input
            ref={inputRef}
            className="input h-12 pl-11 pr-11 text-base"
            placeholder="Search by song title, artist or album…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSuggestOpen(true);
            }}
            onFocus={() => setSuggestOpen(true)}
            onBlur={() => setTimeout(() => setSuggestOpen(false), 160)}
            aria-label="Search songs"
            autoComplete="off"
          />
          {q && (
            <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#9a93c4] hover:text-white" onClick={() => { setQ(""); inputRef.current?.focus(); }} aria-label="Clear search">
              <Icon name="x" size={16} />
            </button>
          )}
          {suggestOpen && q.trim().length > 0 && (
            <div className="panel absolute left-0 right-0 top-[calc(100%+6px)] z-40 overflow-hidden p-1.5">
              {suggestions.loading && !suggestions.data ? (
                <div className="flex items-center gap-2 px-3 py-3 text-xs text-[#9a93c4]"><Spinner size={14} /> Searching…</div>
              ) : (suggestions.data?.songs ?? []).length === 0 ? (
                <div className="px-3 py-3 text-xs text-[#9a93c4]">No live suggestions. Press Enter to search or try another spelling.</div>
              ) : (
                suggestions.data!.songs.slice(0, 6).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); pickSuggestion(s.title); }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-violet-500/15"
                  >
                    <Icon name="music" size={15} className="shrink-0 text-pink-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-white">{s.title}</span>
                      <span className="block truncate text-[11px] text-[#8d86b8]">{s.artist}{s.album ? ` · ${s.album}` : ""}</span>
                    </span>
                    <span className="shrink-0 text-[10px] text-[#8d86b8]">{formatClock(s.duration_seconds)}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block min-w-[130px] flex-1 sm:flex-none">
            <span className="label">Genre</span>
            <select className="input input-sm" value={genre} onChange={(e) => setGenre(e.target.value)}>
              <option value="All">All genres</option>
              {(data?.genres ?? []).map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className="block min-w-[130px] flex-1 sm:flex-none">
            <span className="label">Language</span>
            <select className="input input-sm" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="All">All languages</option>
              {(data?.languages ?? []).map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="block min-w-[130px] flex-1 sm:flex-none">
            <span className="label">Sort by</span>
            <select className="input input-sm" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="title">Title A–Z</option>
              <option value="popular">Most played</option>
              <option value="newest">Recently added</option>
            </select>
          </label>
          {filtered && (
            <button type="button" className="btn btn-outline btn-sm" onClick={clearAll}>
              <Icon name="x" size={13} /> Clear filters
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-[#8d86b8]">{loading && !data ? "Searching…" : `${data?.songs.length ?? 0} song${(data?.songs.length ?? 0) === 1 ? "" : "s"}`}</span>
            <button type="button" className="icon-btn" onClick={() => refresh()} title="Refresh" aria-label="Refresh songs"><Icon name="refresh" size={15} className={loading ? "animate-spin" : ""} /></button>
          </div>
        </div>
        <div className="mt-3"><NoRoomNote /></div>
      </section>

      {error && !data ? (
        <div className="panel p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
      ) : loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading song library…" /></div>
      ) : !data ? null : (
        <>
          {showDiscovery && (
            <div className="space-y-5">
              {[
                { title: "Popular songs", icon: "star", items: data.popular, tone: "text-pink-300" },
                { title: "Recently added", icon: "sparkles", items: data.recent, tone: "text-violet-300" },
                { title: `Recommended for you · ${data.recommendedGenre}`, icon: "heart", items: data.recommended, tone: "text-sky-300" },
              ].map((block) => (
                <section key={block.title} className="panel p-5">
                  <h2 className="flex items-center gap-2 text-[0.95rem] font-bold text-white">
                    <Icon name={block.icon} size={17} className={block.tone} /> {block.title}
                  </h2>
                  <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                    {block.items.slice(0, 4).map((song) => (
                      <SongItem key={`${block.title}-${song.id}`} song={song} onSing={sing} singBusy={busyId === song.id} onFavoriteChanged={onFavoriteChanged} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          <section className="panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[0.95rem] font-bold text-white">{filtered ? "Search results" : "All songs"}</h2>
              {filtered && (
                <span className="text-xs text-[#8d86b8]">
                  {debouncedQ.trim() ? `“${debouncedQ.trim()}” · ` : ""}{genre !== "All" ? `${genre} · ` : ""}{language !== "All" ? `${language} · ` : ""}{data.songs.length} found
                </span>
              )}
            </div>
            {data.songs.length === 0 ? (
              <div className="mt-3">
                <EmptyState icon="search" title="No songs match your search" text="Try a different title, artist, genre or language. If the song is missing from the library, send a song request.">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear filters</button>
                  <Link href="/dashboard/room#request" className="btn btn-primary btn-sm"><Icon name="ticket" size={14} /> Request a song</Link>
                </EmptyState>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                {data.songs.map((song) => (
                  <SongItem key={song.id} song={song} onSing={sing} singBusy={busyId === song.id} onFavoriteChanged={onFavoriteChanged} />
                ))}
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-400/15 bg-violet-500/[0.06] px-4 py-3.5 text-xs text-[#b6b0dc]">
            <span className="flex items-center gap-2"><Icon name="ticket" size={16} className="text-orange-300" /> Can&apos;t find a song? Send a request and staff will review it for the library.</span>
            <Link href="/dashboard/room#request" className="btn btn-ghost btn-sm"><Icon name="send" size={13} /> Request a song</Link>
          </div>
        </>
      )}
    </div>
  );
}
