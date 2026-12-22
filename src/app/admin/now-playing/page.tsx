"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, LiveBadge, LoadingBlock, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import type { NowPlayingSession } from "@/lib/admin-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatElapsed, formatRelative } from "@/lib/format-extra";

export default function AdminNowPlayingPage() {
  const { data, error, loading, refresh } = usePoll<{ serverNow: string; nowPlaying: NowPlayingSession[] }>("/api/admin/now-playing", 4000);
  const { toast } = useToast();
  const [skipTarget, setSkipTarget] = useState<null | { queueId: number; title: string; sessionId: number }>(null);
  const [busy, setBusy] = useState(false);

  const doSkip = async () => {
    if (!skipTarget) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>("/api/admin/queue", { method: "POST", body: { action: "skip_current", entryId: skipTarget.queueId } });
      toast(res.message ?? "Song skipped.", "success");
      setSkipTarget(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Now Playing"
        subtitle="Live karaoke sessions across all rooms. Positions follow the customer's actual audio playback."
        actions={
          <>
            <LiveBadge label="Live · updates every 4s" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
              <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </>
        }
      />

      {loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading live sessions…" /></div>
      ) : error && !data ? (
        <ErrorBlock message={error} onRetry={() => refresh()} />
      ) : data && data.nowPlaying.length === 0 ? (
        <div className="panel p-5">
          <EmptyState icon="music" title="No active karaoke sessions" text="When a customer checks in, their room, current song and playback progress appear here.">
            <Link href="/admin/reservations" className="btn btn-primary btn-sm"><Icon name="calendar" size={14} /> Open reservations</Link>
            <Link href="/admin/rooms" className="btn btn-ghost btn-sm"><Icon name="rooms" size={14} /> View rooms</Link>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {data?.nowPlaying.map((s) => {
            const c = s.current;
            const pct = c && c.duration_seconds > 0 ? Math.min(100, (c.position / c.duration_seconds) * 100) : 0;
            return (
              <section key={s.sessionId} className="panel overflow-hidden">
                <div className="viewer-bg p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold text-white">{s.roomName}</span>
                      <StatusBadge status="occupied" label="Live session" />
                      {c && <StatusBadge status={c.state === "playing" ? "playing" : c.state === "paused" ? "paused" : "stopped"} label={c.state === "playing" ? "Playing" : c.state === "paused" ? "Paused" : "Ready"} />}
                    </div>
                    <span className="flex items-center gap-1 text-[11px] text-[#9a93c4]">
                      <Icon name="clock" size={12} /> {formatElapsed(s.startedAt)} · {s.guestCount} guests
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9a93c4]">
                    Customer: <span className="font-semibold text-[#d9d5f0]">{s.customerName}</span> · Session #{s.sessionId}
                  </p>

                  {c ? (
                    <div className="mt-4 rounded-2xl border border-violet-400/12 bg-black/30 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-pink-300">Current song</span>
                        {c.audio_status === "unavailable" ? <Badge tone="slate">No licensed audio</Badge> : <Badge tone="purple">Requested by {c.requestedByName}</Badge>}
                      </div>
                      <p className="mt-1.5 truncate text-lg font-extrabold text-white">{c.title}</p>
                      <p className="truncate text-sm text-pink-200">{c.artist}</p>
                      <div className="mt-3 flex items-center gap-3">
                        <ProgressBar value={pct} max={100} tone="pink" className="flex-1" />
                        <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#c9c3e8]">{formatRelative(c.position, c.duration_seconds)}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setSkipTarget({ queueId: c.queueId, title: c.title, sessionId: s.sessionId })}>
                          <Icon name="next" size={14} /> Skip song
                        </button>
                        <Link href="/admin/queue" className="btn btn-ghost btn-sm">
                          <Icon name="list" size={14} /> Manage queue
                        </Link>
                        <Link href={`/admin/rooms/${s.roomId}`} className="btn btn-outline btn-sm">
                          <Icon name="door" size={14} /> Room details
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-2xl border border-dashed border-violet-400/20 bg-black/20 px-4 py-5 text-center text-xs text-[#9a93c4]">
                      No song is playing in this room right now. {s.queueCount} song{s.queueCount === 1 ? "" : "s"} waiting.
                    </div>
                  )}

                  <div className="mt-4">
                    <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[#9a93c4]">Up next · {s.queueCount}</p>
                    {s.queue.length === 0 ? (
                      <p className="mt-1 text-xs text-[#8d86b8]">Queue is empty. The room goes idle after the current song.</p>
                    ) : (
                      <ol className="mt-2 space-y-1.5">
                        {s.queue.slice(0, 4).map((q) => (
                          <li key={q.queueId} className="flex items-center gap-2 text-xs">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-[10px] font-bold text-violet-200">{q.position}</span>
                            <span className="truncate font-semibold text-white">{q.title}</span>
                            <span className="truncate text-[#8d86b8]">· {q.artist}</span>
                            {q.audio_status === "unavailable" && <span className="badge badge-slate ml-auto shrink-0">No audio</span>}
                          </li>
                        ))}
                        {s.queue.length > 4 && <li className="pl-7 text-[11px] text-[#8d86b8]">+{s.queue.length - 4} more in the queue</li>}
                      </ol>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(skipTarget)}
        title="Skip the current song?"
        message={<>Skip <b className="text-white">{skipTarget?.title}</b>? The next song in the queue starts and the customer's player updates automatically.</>}
        confirmLabel={busy ? "Skipping…" : "Skip song"}
        busy={busy}
        onConfirm={doSkip}
        onClose={() => setSkipTarget(null)}
      />
    </div>
  );
}
