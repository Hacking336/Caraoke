"use client";

import Link from "next/link";
import { useState } from "react";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, LiveBadge, LoadingBlock, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import type { PlayerData } from "@/lib/player-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock, formatRelative } from "@/lib/format-extra";

export default function CustomerQueuePage() {
  const player = usePoll<PlayerData>("/api/me/player", 3000);
  const { toast } = useToast();
  const [confirmRemove, setConfirmRemove] = useState<null | { queueId: number; title: string }>(null);
  const [busy, setBusy] = useState(false);

  const data = player.data;
  const current = data?.current ?? null;
  const queue = data?.queue ?? [];

  const removePending = async () => {
    if (!confirmRemove) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/me/queue?id=${confirmRemove.queueId}`, { method: "DELETE" });
      toast(res.message ?? "Removed from queue.", "success");
      setConfirmRemove(null);
      await player.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  // Estimate start times cumulatively from the current song's remaining time.
  const nowMs = Date.now();
  const currentRemaining = current ? Math.max(0, current.song.duration_seconds - current.playback.position) : 0;
  let offsetSeconds = currentRemaining;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Song Queue"
        subtitle="Your room's live queue. You can remove songs you requested while they are still waiting. Staff changes appear here automatically."
        actions={
          <>
            <LiveBadge />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => player.refresh()}><Icon name="refresh" size={14} className={player.loading ? "animate-spin" : ""} /> Refresh</button>
            <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="plus" size={14} /> Add songs</Link>
          </>
        }
      />

      {player.error && !data ? (
        <div className="panel p-5"><ErrorBlock message={player.error} onRetry={() => player.refresh()} /></div>
      ) : player.loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading your queue…" /></div>
      ) : data?.state !== "active" ? (
        <div className="panel p-5">
          <EmptyState icon="door" title="No active room session" text="The queue belongs to your karaoke room session. Start a session or check in with a reservation to unlock the queue.">
            <Link href="/dashboard/room" className="btn btn-primary btn-sm"><Icon name="door" size={14} /> Room Info</Link>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <section className="panel xl:col-span-3">
            <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Currently playing · {data.room?.name}</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Songs play in queue order. The current song is never interrupted by new requests.</p>
              </div>
              <Badge tone="purple">{queue.length} waiting · max {data.prefs?.queue_max_per_session ?? 8}</Badge>
            </header>
            <div className="p-5 pt-4">
              {current ? (
                <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-pink-400/20 bg-pink-500/[0.05] p-4">
                  <Artwork song={current.song} size={72} rounded="rounded-xl" glow />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={current.playback.state === "playing" ? "playing" : current.playback.state === "paused" ? "paused" : "stopped"} label={current.playback.state === "playing" ? "Now singing" : current.playback.state === "paused" ? "Paused" : "Ready to play"} />
                      {current.song.audio_status === "unavailable" && <Badge tone="slate">No licensed audio</Badge>}
                      <span className="text-[11px] text-[#9a93c4]">Requested by {current.requestedByName}</span>
                    </div>
                    <p className="mt-1.5 truncate text-lg font-extrabold text-white">{current.song.title}</p>
                    <p className="truncate text-sm text-pink-200">{current.song.artist}</p>
                    <div className="mt-2.5 flex items-center gap-3">
                      <ProgressBar value={current.playback.position} max={current.song.duration_seconds} tone="pink" className="flex-1" />
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#b6b0dc]">{formatRelative(current.playback.position, current.song.duration_seconds)}</span>
                    </div>
                  </div>
                  <Link href="/dashboard/sing" className="btn btn-primary shrink-0"><Icon name="mic" size={15} /> Open player</Link>
                </div>
              ) : (
                <EmptyState icon="music" title="Nothing playing yet" text="Add a song from Search Songs. If the queue is empty, your first song starts right away.">
                  <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="search" size={14} /> Find a song</Link>
                </EmptyState>
              )}
            </div>
          </section>

          <section className="panel xl:col-span-3">
            <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">Up next</h2>
              <span className="text-xs text-[#8d86b8]">Position 1 plays next</span>
            </header>
            <div className="p-4 pt-3">
              {queue.length === 0 ? (
                <EmptyState icon="list" title="No waiting songs" text="Your queue is empty. Search for a song and press Sing to add it.">
                  <Link href="/dashboard/search" className="btn btn-pink btn-sm"><Icon name="search" size={14} /> Search songs</Link>
                </EmptyState>
              ) : (
                <ol className="space-y-2.5">
                  {queue.map((q) => {
                    const startMs = nowMs + offsetSeconds * 1000;
                    const startsAt = new Date(startMs).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit", hour12: true });
                    offsetSeconds += q.song.duration_seconds;
                    const estTotalMinutes = Math.round((startMs - nowMs) / 60000);
                    return (
                      <li key={q.queueId} className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-400/10 bg-black/20 p-3 sm:flex-nowrap">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600/45 to-fuchsia-600/25 text-sm font-black text-white">{q.position}</span>
                        <Artwork song={q.song} size={48} rounded="rounded-lg" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-white">{q.song.title}</p>
                          <p className="truncate text-xs text-[#9a93c4]">{q.song.artist} · requested by {q.requestedByName}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone="amber">Waiting</Badge>
                            <Badge tone="purple">Duration {formatClock(q.song.duration_seconds)}</Badge>
                            {q.song.audio_status === "unavailable" && <Badge tone="slate">No licensed audio</Badge>}
                            <span className="text-[10px] text-[#8d86b8]">Est. start {startsAt}{estTotalMinutes > 0 ? ` (~${estTotalMinutes} min)` : ""}</span>
                          </div>
                        </div>
                        <button type="button" className="btn btn-outline btn-sm shrink-0" onClick={() => setConfirmRemove({ queueId: q.queueId, title: q.song.title })}>
                          <Icon name="trash" size={13} /> Remove
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-[#8d86b8]">
                Removing a waiting song never interrupts the current song. Staff can reorder or skip songs from the admin console, and your queue updates within a few seconds.
              </p>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove this song from your queue?"
        message={<>Remove <b className="text-white">{confirmRemove?.title}</b> from the waiting queue? The current song keeps playing.</>}
        confirmLabel={busy ? "Removing…" : "Remove song"}
        busy={busy}
        onConfirm={removePending}
        onClose={() => setConfirmRemove(null)}
      />
    </div>
  );
}
