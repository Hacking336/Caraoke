"use client";

import { useEffect, useState } from "react";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Spinner, StatusBadge, Tabs } from "@/components/ui";
import type { QueueSong } from "@/lib/admin-types";
import { api, errorMessage, useDebounced, usePoll } from "@/lib/client";
import { formatClock } from "@/lib/format-extra";

const GENRES = ["OPM", "Pop", "Rock", "Ballad", "R&B", "K-Pop", "Classic", "Love Songs", "Duets"];
const LANGUAGES = ["Filipino", "English", "Korean", "Japanese", "Spanish", "Instrumental"];

type AdminSong = QueueSong & {
  lyricLines: number;
  lyricProvider: string | null;
  lyricUpdatedAt: string | null;
  playCount: number;
  favoriteCount: number;
  queueCount: number;
};

type SongRequest = {
  id: number;
  user_id: number;
  customer_name: string;
  customer_email: string;
  title: string;
  artist: string;
  notes: string | null;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
};

const SAMPLE_TIMING = JSON.stringify(
  {
    lines: [
      {
        start: 4,
        end: 8,
        text: "First line of the lyric",
        words: [
          { start: 4, end: 4.8, text: "First" },
          { start: 4.8, end: 5.3, text: "line" },
          { start: 5.3, end: 5.8, text: "of" },
          { start: 5.8, end: 6.4, text: "the" },
          { start: 6.4, end: 8, text: "lyric" },
        ],
      },
      { start: 8.6, end: 12, text: "Second line with line-level timing only" },
    ],
  },
  null,
  2
);

function SongFormModal({
  open,
  songId,
  preset,
  onClose,
  onSaved,
}: {
  open: boolean;
  songId: number | null;
  preset?: { title: string; artist: string } | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const editing = Boolean(songId);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    artist: "",
    album: "",
    genre: "Pop",
    language: "English",
    duration_seconds: "180",
    audio_status: "unavailable",
    audio_url: "",
    guide_audio_url: "",
    audio_source: "",
    lyrics_source: "",
    lyrics_timing: "",
    artwork_url: "",
  });
  const [artworkData, setArtworkData] = useState<string | null>(null);
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null);
  const [removeArtwork, setRemoveArtwork] = useState(false);
  const [artworkVersion, setArtworkVersion] = useState(0);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setArtworkData(null);
    setRemoveArtwork(false);
    setArtworkVersion(0);
    if (songId) {
      setLoading(true);
      api<{ song: QueueSong; lyrics: { provider: string; timing_json: string } | null }>(`/api/admin/songs/${songId}`)
        .then((res) => {
          const s = res.song;
          setForm({
            title: s.title,
            artist: s.artist,
            album: s.album ?? "",
            genre: s.genre,
            language: s.language,
            duration_seconds: String(s.duration_seconds),
            audio_status: s.audio_status,
            audio_url: s.audio_url ?? "",
            guide_audio_url: s.guide_audio_url ?? "",
            audio_source: s.audio_source ?? "",
            lyrics_source: s.lyrics_source ?? "",
            lyrics_timing: res.lyrics ? JSON.stringify(JSON.parse(res.lyrics.timing_json), null, 2) : "",
            artwork_url: s.artwork_url ?? "",
          });
          setArtworkPreview(s.artwork_url ? s.artwork_url : s.has_artwork ? `/api/songs/${songId}/artwork?v=${Date.now()}` : null);
        })
        .catch((err) => setError(errorMessage(err)))
        .finally(() => setLoading(false));
    } else {
      setForm({
        title: preset?.title ?? "",
        artist: preset?.artist ?? "",
        album: "",
        genre: "Pop",
        language: "English",
        duration_seconds: "180",
        audio_status: "unavailable",
        audio_url: "",
        guide_audio_url: "",
        audio_source: "",
        lyrics_source: "",
        lyrics_timing: "",
        artwork_url: "",
      });
      setArtworkPreview(null);
    }
  }, [open, songId, preset]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      setError("Artwork must be a PNG, JPG, WEBP or GIF image.");
      return;
    }
    if (file.size > 2_000_000) {
      setError("Artwork image is too large. Use an image under 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result);
      setArtworkData(data);
      setArtworkPreview(data);
      setRemoveArtwork(false);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const clearArtwork = () => {
    setArtworkData(null);
    setArtworkPreview(null);
    setRemoveArtwork(true);
    setForm((f) => ({ ...f, artwork_url: "" }));
  };

  const insertSampleTiming = () => {
    setForm((f) => ({ ...f, lyrics_timing: SAMPLE_TIMING }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const duration = Number(form.duration_seconds);
    if (!form.title.trim() || !form.artist.trim()) return setError("Song title and artist are required.");
    if (!Number.isFinite(duration) || duration < 5 || duration > 3600) return setError("Duration must be between 5 and 3600 seconds.");
    if (form.audio_status !== "unavailable" && !form.audio_url.trim()) return setError("Add an audio URL, or set audio status to unavailable.");
    if (form.lyrics_timing.trim()) {
      try {
        const parsed = JSON.parse(form.lyrics_timing);
        if (!parsed || !Array.isArray(parsed.lines)) throw new Error("bad");
      } catch {
        return setError("Lyric timing data is not valid JSON with a lines array.");
      }
    }
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      artist: form.artist.trim(),
      album: form.album.trim(),
      genre: form.genre,
      language: form.language,
      duration_seconds: duration,
      audio_status: form.audio_status,
      audio_url: form.audio_url.trim(),
      guide_audio_url: form.guide_audio_url.trim(),
      audio_source: form.audio_source.trim(),
      lyrics_source: form.lyrics_source.trim(),
      lyrics_timing: form.lyrics_timing.trim() || null,
      artwork_url: form.artwork_url.trim(),
    };
    if (artworkData) payload.artwork_data = artworkData;
    if (removeArtwork && !artworkData) payload.remove_artwork = true;

    setSaving(true);
    try {
      const res = editing
        ? await api<{ message: string }>(`/api/admin/songs/${songId}`, { method: "PATCH", body: payload })
        : await api<{ message: string }>("/api/admin/songs", { method: "POST", body: payload });
      onSaved(res.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      title={editing ? "Edit song" : "Add a song"}
      subtitle="Song metadata, licensed audio configuration and synchronized lyric timing."
      maxWidth="max-w-3xl"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" form="song-form" className="btn btn-primary" disabled={saving || loading}>
            {saving && <Spinner size={14} />}
            {editing ? "Save changes" : "Add to library"}
          </button>
        </>
      }
    >
      {loading ? (
        <LoadingBlock label="Loading song…" />
      ) : (
        <form id="song-form" onSubmit={submit} className="space-y-4" noValidate>
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-rose-300" /> <span>{error}</span>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Song title">
              <input className="input" value={form.title} onChange={set("title")} placeholder="e.g. Lilac Lanterns" required />
            </Field>
            <Field label="Artist">
              <input className="input" value={form.artist} onChange={set("artist")} placeholder="e.g. The Caraoke Demo Ensemble" required />
            </Field>
            <Field label="Album (optional)">
              <input className="input" value={form.album} onChange={set("album")} placeholder="Album name" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Genre">
                <select className="input" value={form.genre} onChange={set("genre")}>
                  {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="Language">
                <select className="input" value={form.language} onChange={set("language")}>
                  {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Duration (seconds)" hint={`Shown as ${formatClock(Number(form.duration_seconds) || 0)}. For demo audio, match the real file length.`}>
              <input className="input" type="number" min={5} max={3600} value={form.duration_seconds} onChange={set("duration_seconds")} required />
            </Field>
            <Field label="Album artwork URL (optional)" hint="Or upload an image file below (PNG, JPG, WEBP, GIF under 2 MB).">
              <input className="input" value={form.artwork_url} onChange={set("artwork_url")} placeholder="https://… or leave empty" />
            </Field>
          </div>

          <div className="panel-soft flex flex-wrap items-center gap-4 p-3.5">
            {artworkPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={artworkPreview} alt="Artwork preview" className="h-20 w-20 rounded-xl border border-white/10 object-cover" />
            ) : (
              <Artwork song={{ title: form.title || "New song", artist: form.artist }} size={80} rounded="rounded-xl" />
            )}
            <div className="min-w-0 flex-1">
              <p className="label">Upload album artwork</p>
              <div className="flex flex-wrap items-center gap-2">
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onFile} className="block w-full max-w-xs text-xs text-[#b6b0dc] file:mr-3 file:rounded-lg file:border-0 file:bg-violet-500/25 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-violet-100 hover:file:bg-violet-500/40" />
                {(artworkPreview || artworkData) && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={clearArtwork}>
                    <Icon name="trash" size={13} /> Remove artwork
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-[#8d86b8]">Without artwork, Caraoke shows generated cover art from the song title.</p>
            </div>
          </div>

          <div className="panel-soft space-y-4 p-4">
            <div>
              <h3 className="text-sm font-bold text-white">Karaoke audio</h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#8d86b8]">
                Use original demo recordings, your own licensed karaoke files, or URLs from an authorized karaoke content provider. Songs marked “unavailable” stay in the library as metadata only and never pretend to play.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Audio status">
                <select className="input" value={form.audio_status} onChange={set("audio_status")}>
                  <option value="unavailable">Unavailable — metadata only</option>
                  <option value="demo">Original demo recording</option>
                  <option value="licensed">Licensed karaoke audio</option>
                </select>
              </Field>
              <Field label="Audio source / license note">
                <input className="input" value={form.audio_source} onChange={set("audio_source")} placeholder="e.g. Licensed from provider X, license #123" />
              </Field>
              <Field label="Karaoke audio URL" hint="Example demo files: /audio/lilac-lanterns.wav, /audio/neon-harbor.wav, /audio/paper-moon-parade.wav, /audio/midnight-jeepney.wav, /audio/tahan-na-umaga-na.wav, /audio/harbor-lights-instrumental.wav">
                <input className="input" value={form.audio_url} onChange={set("audio_url")} placeholder="/audio/… or https://…" />
              </Field>
              <Field label="Guide melody URL (optional)" hint="A second version with a guide vocal or melody. Shown as an audio option in the player.">
                <input className="input" value={form.guide_audio_url} onChange={set("guide_audio_url")} placeholder="Optional alternative track" />
              </Field>
            </div>
          </div>

          <div className="panel-soft space-y-4 p-4">
            <div>
              <h3 className="text-sm font-bold text-white">Synchronized lyrics</h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#8d86b8]">
                Provide your own timed lyric data only when you have the rights. Each line has start/end seconds; words are optional for word-by-word highlighting.
              </p>
            </div>
            <Field label="Lyrics source / rights note">
              <input className="input" value={form.lyrics_source} onChange={set("lyrics_source")} placeholder="e.g. Original demo lyrics (Caraoke), or licensed lyric provider" />
            </Field>
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="label mb-0">Lyric timing JSON</span>
                <div className="flex gap-1.5">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={insertSampleTiming}>
                    <Icon name="sparkles" size={13} /> Load format example
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm((f) => ({ ...f, lyrics_timing: "" }))}>
                    Clear
                  </button>
                </div>
              </div>
              <textarea
                className="input font-mono text-xs"
                rows={8}
                value={form.lyrics_timing}
                onChange={set("lyrics_timing")}
                placeholder={'{ "lines": [ { "start": 0, "end": 4, "text": "…", "words": [ … ] } ] }'}
                spellCheck={false}
              />
              <p className="mt-1 text-[11px] text-[#8d86b8]">Leave empty for instrumental tracks or when lyric timing is not available yet.</p>
            </div>
          </div>
          <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
        </form>
      )}
    </Modal>
  );
}

export default function AdminSongsPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState("songs");
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q, 300);
  const [genre, setGenre] = useState("All");
  const [language, setLanguage] = useState("All");
  const [status, setStatus] = useState("active");

  const params = new URLSearchParams();
  if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
  if (genre !== "All") params.set("genre", genre);
  if (language !== "All") params.set("language", language);
  params.set("status", status);
  const { data, error, loading, refresh } = usePoll<{ songs: AdminSong[]; genres: string[]; languages: string[] }>(`/api/admin/songs?${params.toString()}`, 8000);
  const requestsPoll = usePoll<{ requests: SongRequest[] }>("/api/admin/requests", 8000);
  const requests = requestsPoll.data?.requests ?? [];
  const pendingCount = requests.filter((r) => r.status === "pending").length;

  const [formState, setFormState] = useState<null | { songId: number | null; preset?: { title: string; artist: string } | null; requestId?: number }>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminSong | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  const toggleActive = async (song: AdminSong) => {
    setRowBusy(song.id);
    try {
      const res = await api<{ message: string }>(`/api/admin/songs/${song.id}`, { method: "PATCH", body: { action: "toggle_active" } });
      toast(res.message, "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await api<{ message: string }>(`/api/admin/songs/${confirmDelete.id}`, { method: "DELETE" });
      toast(res.message, "success");
      setConfirmDelete(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDeleting(false);
    }
  };

  const onSaved = async (message: string) => {
    const state = formState;
    setFormState(null);
    toast(message, "success");
    if (state?.requestId) {
      try {
        await api(`/api/admin/requests?id=${state.requestId}`, { method: "PATCH", body: { status: "added" } });
        toast("Song request marked as added to library.", "success");
      } catch {
        /* request update is secondary */
      }
      requestsPoll.refresh();
    }
    refresh();
  };

  const updateRequest = async (req: SongRequest, newStatus: string) => {
    try {
      const res = await api<{ message: string }>(`/api/admin/requests?id=${req.id}`, { method: "PATCH", body: { status: newStatus } });
      toast(res.message, "success");
      requestsPoll.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const songs = data?.songs ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Song Library"
        subtitle="Manage song metadata, album artwork, licensed audio, lyric timing and customer requests."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { refresh(); requestsPoll.refresh(); }}>
              <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormState({ songId: null })}>
              <Icon name="plus" size={14} /> Add Song
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          tabs={[
            { id: "songs", label: "Songs", count: songs.length },
            { id: "requests", label: "Song Requests", count: pendingCount },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === "songs" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8d86b8]" />
              <input className="input input-sm w-48 pl-9 sm:w-60" placeholder="Search title, artist, album" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search songs" />
            </div>
            <select className="input input-sm w-auto" value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filter by genre">
              <option value="All">All genres</option>
              {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <select className="input input-sm w-auto" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Filter by language">
              <option value="All">All languages</option>
              {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <select className="input input-sm w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
              <option value="active">Active</option>
              <option value="inactive">Deactivated</option>
              <option value="all">All</option>
            </select>
          </div>
        )}
      </div>

      {tab === "songs" && (
        <section className="panel overflow-hidden">
          {error && !data ? (
            <div className="p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
          ) : loading && !data ? (
            <LoadingBlock label="Loading song library…" />
          ) : songs.length === 0 ? (
            <div className="p-5">
              <EmptyState icon="library" title="No songs match these filters" text="Change the search or filters, or add a new song to the library.">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormState({ songId: null })}><Icon name="plus" size={14} /> Add Song</button>
              </EmptyState>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Song</th>
                    <th>Genre</th>
                    <th>Language</th>
                    <th>Duration</th>
                    <th>Audio</th>
                    <th>Lyrics</th>
                    <th>Plays</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {songs.map((song) => (
                    <tr key={song.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Artwork song={song} size={42} rounded="rounded-lg" />
                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate text-[0.84rem] font-bold text-white">{song.title}</p>
                            <p className="max-w-[220px] truncate text-[11px] text-[#9a93c4]">{song.artist}{song.album ? ` · ${song.album}` : ""}</p>
                          </div>
                        </div>
                      </td>
                      <td><Badge tone="purple">{song.genre}</Badge></td>
                      <td className="whitespace-nowrap text-xs">{song.language}</td>
                      <td className="whitespace-nowrap text-xs tabular-nums">{formatClock(song.duration_seconds)}</td>
                      <td>
                        {song.audio_status === "unavailable" ? (
                          <StatusBadge status="unavailable" />
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={song.audio_status} label={song.audio_status === "demo" ? "Demo track" : "Licensed"} />
                            {song.is_demo ? <span className="text-[10px] text-[#8d86b8]">original demo</span> : null}
                          </div>
                        )}
                      </td>
                      <td>
                        {song.lyricLines > 0 ? (
                          <div className="flex flex-col items-start gap-1">
                            <Badge tone="blue">{song.lyricLines} lines</Badge>
                            <span className="text-[10px] text-[#8d86b8]">{song.lyricProvider ?? "timed"}</span>
                          </div>
                        ) : (
                          <Badge tone="slate">No timing</Badge>
                        )}
                      </td>
                      <td className="text-sm font-bold text-pink-200">{song.playCount}</td>
                      <td>{song.is_active ? <StatusBadge status="active" /> : <StatusBadge status="inactive" />}</td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          <button type="button" className="icon-btn" title="Edit song" aria-label={`Edit ${song.title}`} onClick={() => setFormState({ songId: song.id })}>
                            <Icon name="edit" size={15} />
                          </button>
                          <button type="button" className="icon-btn" title={song.is_active ? "Deactivate song" : "Activate song"} aria-label={`${song.is_active ? "Deactivate" : "Activate"} ${song.title}`} disabled={rowBusy === song.id} onClick={() => toggleActive(song)}>
                            <Icon name="power" size={15} />
                          </button>
                          <button type="button" className="icon-btn text-rose-300 hover:bg-rose-500/15" title="Delete song" aria-label={`Delete ${song.title}`} onClick={() => setConfirmDelete(song)}>
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "requests" && (
        <section className="panel overflow-hidden">
          {requestsPoll.loading && !requestsPoll.data ? (
            <LoadingBlock label="Loading song requests…" />
          ) : requestsPoll.error && !requestsPoll.data ? (
            <div className="p-5"><ErrorBlock message={requestsPoll.error} onRetry={() => requestsPoll.refresh()} /></div>
          ) : requests.length === 0 ? (
            <div className="p-5"><EmptyState icon="message" title="No song requests" text="Customers can request songs that are not in the library from their Song Requests page." /></div>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Requested song</th>
                    <th>Notes</th>
                    <th>Requested</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <p className="font-semibold text-white">{r.customer_name}</p>
                        <p className="text-[11px] text-[#8d86b8]">{r.customer_email}</p>
                      </td>
                      <td>
                        <p className="font-semibold text-white">{r.title}</p>
                        <p className="text-[11px] text-[#9a93c4]">{r.artist}</p>
                      </td>
                      <td className="max-w-[200px] text-xs text-[#b6b0dc]">{r.notes || "—"}</td>
                      <td className="whitespace-nowrap text-xs text-[#9a93c4]">{new Date(r.created_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" })}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {(r.status === "pending" || r.status === "approved") && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormState({ songId: null, preset: { title: r.title, artist: r.artist }, requestId: r.id })}>
                              <Icon name="plus" size={13} /> Add to library
                            </button>
                          )}
                          {r.status === "pending" && (
                            <>
                              <button type="button" className="btn btn-success btn-sm" onClick={() => updateRequest(r, "approved")}>Approve</button>
                              <button type="button" className="btn btn-danger btn-sm" onClick={() => updateRequest(r, "rejected")}>Reject</button>
                            </>
                          )}
                          {r.status === "approved" && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => updateRequest(r, "pending")}>Reopen</button>
                          )}
                          {r.status === "added" && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => updateRequest(r, "pending")}>Reopen</button>
                          )}
                          {r.status === "rejected" && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => updateRequest(r, "pending")}>Reopen</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <SongFormModal
        open={Boolean(formState)}
        songId={formState?.songId ?? null}
        preset={formState?.preset ?? null}
        onClose={() => setFormState(null)}
        onSaved={onSaved}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete this song?"
        message={
          <>
            <b className="text-white">{confirmDelete?.title}</b> by {confirmDelete?.artist} will be removed. If the song has play history or active queue entries, it is deactivated instead so reports stay accurate.
          </>
        }
        confirmLabel={deleting ? "Deleting…" : "Delete song"}
        busy={deleting}
        onConfirm={doDelete}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  );
}
