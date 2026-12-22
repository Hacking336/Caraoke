"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { ConfirmDialog, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Spinner } from "@/components/ui";
import { NoRoomNote, SongItem, useSing, type ListSong } from "@/components/SongItem";
import { api, errorMessage, useDebounced, usePoll } from "@/lib/client";
import { formatClock, formatDuration, relativeTime } from "@/lib/format-extra";

type Playlist = { id: number; name: string; created_at: string; updated_at: string; totalDuration: number; songs: ListSong[] };

export default function PlaylistsPage() {
  const { toast } = useToast();
  const { data, error, loading, refresh } = usePoll<{ playlists: Playlist[] }>("/api/me/playlists", 8000);
  const playlists = data?.playlists ?? [];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Playlist | null>(null);
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const debouncedAddQuery = useDebounced(addQuery, 250);
  const [addingId, setAddingId] = useState<number | null>(null);

  const selected = playlists.find((p) => p.id === selectedId) ?? playlists[0] ?? null;
  useEffect(() => {
    if (playlists.length > 0 && (!selectedId || !playlists.some((p) => p.id === selectedId))) {
      setSelectedId(playlists[0].id);
    }
    if (playlists.length === 0 && selectedId !== null) setSelectedId(null);
  }, [playlists, selectedId]);

  const { sing, busyId } = useSing(() => refresh());

  const library = usePoll<{ songs: ListSong[] }>(
    addOpen ? `/api/me/songs?q=${encodeURIComponent(debouncedAddQuery.trim())}&limit=40` : null,
    15000
  );

  const createPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      toast("Enter a playlist name.", "error");
      return;
    }
    setCreating(true);
    try {
      const res = await api<{ id: number; message?: string }>("/api/me/playlists", { method: "POST", body: { name: newName.trim() } });
      toast(res.message ?? "Playlist created.", "success");
      setNewName("");
      setSelectedId(res.id);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setCreating(false);
    }
  };

  const renamePlaylist = async () => {
    if (!selected) return;
    if (!renameValue.trim()) return toast("Playlist name is required.", "error");
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/me/playlists/${selected.id}`, { method: "PATCH", body: { action: "rename", name: renameValue.trim() } });
      toast(res.message ?? "Playlist renamed.", "success");
      setRenameOpen(false);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const deletePlaylist = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/me/playlists/${deleteTarget.id}`, { method: "DELETE" });
      toast(res.message ?? "Playlist deleted.", "success");
      setDeleteTarget(null);
      setSelectedId(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const removeSong = async (song: ListSong) => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/me/playlists/${selected.id}`, { method: "PATCH", body: { action: "remove_song", songId: song.id } });
      toast(res.message ?? "Song removed.", "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const addSong = async (song: ListSong) => {
    if (!selected) return;
    setAddingId(song.id);
    try {
      const res = await api<{ message?: string }>(`/api/me/playlists/${selected.id}`, { method: "PATCH", body: { action: "add_song", songId: song.id } });
      toast(res.message ?? "Song added.", "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setAddingId(null);
    }
  };

  const selectedSongIds = new Set((selected?.songs ?? []).map((s) => s.id));

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Playlist"
        subtitle="Build playlists for your sessions, rename them, and play songs from any playlist into your room queue."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
            <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="search" size={14} /> Find songs</Link>
          </>
        }
      />
      <NoRoomNote />

      {error && !data ? (
        <div className="panel p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
      ) : loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading playlists…" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_1fr]">
          {/* Playlist list */}
          <div className="space-y-4">
            <section className="panel p-4">
              <h2 className="text-[0.95rem] font-bold text-white">Your playlists</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">{playlists.length} playlist{playlists.length === 1 ? "" : "s"}</p>
              <div className="mt-3 space-y-1.5">
                {playlists.length === 0 && <p className="rounded-xl border border-dashed border-violet-400/20 px-3 py-4 text-center text-xs text-[#8d86b8]">No playlists yet. Create your first one below.</p>}
                {playlists.map((p) => {
                  const active = selected?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                        active ? "border-violet-400/50 bg-violet-500/20 text-white" : "border-violet-400/10 bg-black/20 text-[#b6b0dc] hover:border-violet-400/30"
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${active ? "bg-gradient-to-br from-violet-500 to-pink-500 text-white" : "bg-violet-500/15 text-violet-300"}`}>
                        <Icon name="playlist" size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{p.name}</span>
                        <span className="block text-[11px] opacity-75">{p.songs.length} song{p.songs.length === 1 ? "" : "s"} · {formatDuration(p.totalDuration)} · updated {relativeTime(p.updated_at)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="panel p-4">
              <h2 className="text-sm font-bold text-white">Create a playlist</h2>
              <form onSubmit={createPlaylist} className="mt-2.5 flex gap-2">
                <input className="input input-sm" placeholder="e.g. Friday Night Set" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} aria-label="New playlist name" />
                <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={creating}>
                  {creating ? <Spinner size={13} /> : <Icon name="plus" size={14} />} Create
                </button>
              </form>
            </section>
          </div>

          {/* Selected playlist */}
          <div>
            {!selected ? (
              <div className="panel p-5">
                <EmptyState icon="playlist" title="No playlist selected" text="Create a playlist on the left, then add songs from the library." />
              </div>
            ) : (
              <section className="panel">
                <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white glow"><Icon name="playlist" size={22} /></span>
                    <div>
                      <h2 className="text-lg font-extrabold text-white">{selected.name}</h2>
                      <p className="text-xs text-[#9a93c4]">{selected.songs.length} song{selected.songs.length === 1 ? "" : "s"} · {formatDuration(selected.totalDuration)} total</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => { setAddQuery(""); setAddOpen(true); }}>
                      <Icon name="plus" size={14} /> Add songs
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRenameValue(selected.name); setRenameOpen(true); }}>
                      <Icon name="edit" size={13} /> Rename
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(selected)}>
                      <Icon name="trash" size={13} /> Delete
                    </button>
                  </div>
                </header>
                <div className="p-5 pt-4">
                  {selected.songs.length === 0 ? (
                    <EmptyState icon="music" title="This playlist is empty" text="Add songs from the library to build your set list.">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => { setAddQuery(""); setAddOpen(true); }}><Icon name="plus" size={14} /> Add songs</button>
                    </EmptyState>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5">
                      {selected.songs.map((song) => (
                        <SongItem
                          key={song.id}
                          song={song}
                          onSing={sing}
                          singBusy={busyId === song.id}
                          onFavoriteChanged={() => refresh()}
                          actions={
                            <button type="button" className="icon-btn text-rose-300 hover:bg-rose-500/15" title="Remove from playlist" aria-label={`Remove ${song.title} from playlist`} disabled={busy} onClick={() => removeSong(song)}>
                              <Icon name="x" size={15} />
                            </button>
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Add songs modal */}
      <Modal
        open={addOpen && Boolean(selected)}
        onClose={() => setAddOpen(false)}
        title={`Add songs to ${selected?.name ?? "playlist"}`}
        subtitle="Search the active library. Songs already in this playlist are marked."
        maxWidth="max-w-2xl"
      >
        <div className="relative mb-3">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8d86b8]" />
          <input className="input pl-9" placeholder="Search title, artist or album…" value={addQuery} onChange={(e) => setAddQuery(e.target.value)} aria-label="Search library" autoFocus />
        </div>
        {library.loading && !library.data ? (
          <LoadingBlock label="Loading songs…" />
        ) : library.error && !library.data ? (
          <ErrorBlock message={library.error} onRetry={() => library.refresh()} />
        ) : (library.data?.songs ?? []).length === 0 ? (
          <EmptyState icon="search" title="No songs found" text="Try another search term." />
        ) : (
          <ul className="scrollbar-thin max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
            {library.data!.songs.map((song) => {
              const already = selectedSongIds.has(song.id);
              return (
                <li key={song.id} className="flex items-center gap-2.5 rounded-xl border border-violet-400/10 bg-black/20 p-2.5">
                  <Artwork song={song} size={40} rounded="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{song.title}</p>
                    <p className="truncate text-[11px] text-[#8d86b8]">{song.artist} · {formatClock(song.duration_seconds)} · {song.genre}</p>
                  </div>
                  {already ? (
                    <span className="badge badge-green shrink-0"><Icon name="check" size={11} /> Added</span>
                  ) : (
                    <button type="button" className="btn btn-ghost btn-sm shrink-0" disabled={addingId === song.id} onClick={() => addSong(song)}>
                      {addingId === song.id ? <Spinner size={13} /> : <Icon name="plus" size={13} />} Add
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Modal>

      {/* Rename modal */}
      <Modal
        open={renameOpen}
        onClose={() => { if (!busy) setRenameOpen(false); }}
        title="Rename playlist"
        maxWidth="max-w-md"
        footer={
          <>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setRenameOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={renamePlaylist}>{busy && <Spinner size={14} />} Save name</button>
          </>
        }
      >
        <Field label="Playlist name">
          <input className="input" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} maxLength={60} autoFocus />
        </Field>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this playlist?"
        message={<><b className="text-white">{deleteTarget?.name}</b> and its {deleteTarget?.songs.length ?? 0} saved song placement{deleteTarget && deleteTarget.songs.length === 1 ? "" : "s"} will be removed. Your favorites and play history are not affected.</>}
        confirmLabel={busy ? "Deleting…" : "Delete playlist"}
        busy={busy}
        onConfirm={deletePlaylist}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
