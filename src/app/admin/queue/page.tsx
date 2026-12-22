"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, LiveBadge, LoadingBlock, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import type { QueueAdminData } from "@/lib/admin-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock, formatElapsed, formatRelative, relativeTime } from "@/lib/format-extra";

type PendingAction = "skip_current" | "remove" | "move_up" | "move_down" | "move_next";

export default function AdminQueuePage() {
  const [selected, setSelected] = useState<number | null>(null);
  const url = `/api/admin/queue${selected ? `?sessionId=${selected}` : ""}`;
  const { data, error, loading, refresh } = usePoll<QueueAdminData>(url, 4000);
  const { toast } = useToast();
  const [confirm, setConfirm] = useState<null | { action: PendingAction; entryId: number; title: string }>(null);
  const [busy, setBusy] = useState(false);
  const [busyEntry, setBusyEntry] = useState<number | null>(null);

  useEffect(() => {
    if (data?.session && selected !== data.session.id) setSelected(data.session.id);
  }, [data?.session, selected]);

  const runAction = async (action: PendingAction, entryId: number, title: string, skipConfirm = false) => {
    if (!skipConfirm) {
      setConfirm({ action, entryId, title });
      return;
    }
    setBusyEntry(entryId);
    try {
      const res = await api<{ message?: string }>("/api/admin/queue", { method: "POST", body: { action, entryId } });
      toast(res.message ?? "Queue updated.", "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyEntry(null);
    }
  };

  const confirmAction = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>("/api/admin/queue", { method: "POST", body: { action: confirm.action, entryId: confirm.entryId } });
      toast(res.message ?? "Queue updated.", "success");
      setConfirm(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const sessions = data?.sessions ?? [];
  const current = data?.current ?? null;
  const pending = data?.pending ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Song Queue"
        subtitle="Reorder, move to next, skip or remove songs. Changes reach the customer's dashboard within seconds."
        actions={
          <>
            <LiveBadge />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
              <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </>
        }
      />

      {sessions.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {sessions.map((s) => {
            const active = data?.session?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelected(s.id)}
                className={`flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                  active ? "border-violet-400/50 bg-violet-500/20 text-white" : "border-violet-400/10 bg-black/20 text-[#b6b0dc] hover:border-violet-400/30"
                }`}
              >
                <Icon name="door" size={15} className={active ? "text-pink-300" : "text-[#8d86b8]"} />
                <span>
                  <span className="block text-xs font-bold">{s.roomName}</span>
                  <span className="block text-[10px] opacity-75">{s.customerName} · {formatElapsed(s.startedAt)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading queues…" /></div>
      ) : error && !data ? (
        <ErrorBlock message={error} onRetry={() => refresh()} />
      ) : sessions.length === 0 ? (
        <div className="panel p-5">
          <EmptyState icon="list" title="No active rooms right now" text="Queues appear here as soon as a customer checks in and adds songs.">
            <Link href="/admin/rooms" className="btn btn-primary btn-sm"><Icon name="rooms" size={14} /> Manage rooms</Link>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
          <section className="panel xl:col-span-3">
            <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">{data?.session?.roomName} · Queue</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">
                  Customer {data?.session?.customerName} · {data?.session?.guestCount} guests · session {data?.session ? formatElapsed(data.session.startedAt) : ""}
                </p>
              </div>
              <Badge tone="purple">{pending.length} waiting</Badge>
            </header>
            <div className="p-5 pt-4">
              {pending.length === 0 ? (
                <EmptyState icon="list" title="No waiting songs" text="The customer can add songs from Search Songs. New requests appear here automatically." />
              ) : (
                <ol className="space-y-2.5">
                  {pending.map((q, idx) => (
                    <li key={q.queueId} className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-400/10 bg-black/20 p-3 sm:flex-nowrap">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600/40 to-fuchsia-600/25 text-xs font-black text-white">
                        {q.position}
                      </span>
                      <Artwork song={q.song} size={46} rounded="rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-white">{q.song.title}</p>
                        <p className="truncate text-[11px] text-[#9a93c4]">
                          {q.song.artist} · {formatClock(q.song.duration_seconds)} · by {q.requestedByName} · {relativeTime(q.createdAt)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {q.song.audio_status === "unavailable" ? <Badge tone="slate">No licensed audio</Badge> : <Badge tone="purple">Playable</Badge>}
                          <Badge tone="amber">pending</Badge>
                          {idx === 0 && <Badge tone="pink">up next</Badge>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" className="icon-btn" title="Move up" aria-label="Move up" disabled={idx === 0 || busyEntry === q.queueId} onClick={() => runAction("move_up", q.queueId, q.song.title, true)}>
                          <Icon name="arrowUp" size={15} />
                        </button>
                        <button type="button" className="icon-btn" title="Move down" aria-label="Move down" disabled={idx === pending.length - 1 || busyEntry === q.queueId} onClick={() => runAction("move_down", q.queueId, q.song.title, true)}>
                          <Icon name="arrowDown" size={15} />
                        </button>
                        <button type="button" className="icon-btn" title="Move to next" aria-label="Move to next" disabled={idx === 0 || busyEntry === q.queueId} onClick={() => runAction("move_next", q.queueId, q.song.title, true)}>
                          <Icon name="flag" size={15} />
                        </button>
                        <button type="button" className="icon-btn text-rose-300 hover:bg-rose-500/15" title="Remove from queue" aria-label="Remove from queue" onClick={() => runAction("remove", q.queueId, q.song.title)}>
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>

          <section className="panel xl:col-span-2">
            <header className="flex items-center justify-between px-5 pt-5">
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Currently Playing</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Live position from the room's karaoke player</p>
              </div>
            </header>
            <div className="p-5 pt-4">
              {current ? (
                <div className="rounded-2xl border border-violet-400/12 bg-black/25 p-4">
                  <div className="flex items-center gap-3">
                    <Artwork song={current.song} size={64} rounded="rounded-xl" glow />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-extrabold text-white">{current.song.title}</p>
                      <p className="truncate text-xs text-pink-200">{current.song.artist}</p>
                      <p className="mt-0.5 text-[11px] text-[#8d86b8]">Requested by {current.requestedByName}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {current.song.audio_status === "unavailable" ? <Badge tone="slate">No licensed audio</Badge> : <Badge tone="purple">{current.song.audio_status === "demo" ? "Original demo track" : "Licensed audio"}</Badge>}
                    {current.hasLyrics ? <Badge tone="blue">Synced lyrics</Badge> : <Badge tone="slate">No lyrics</Badge>}
                    <StatusBadge status={current.playback.state === "playing" ? "playing" : current.playback.state === "paused" ? "paused" : "stopped"} label={current.playback.state === "playing" ? "Playing" : current.playback.state === "paused" ? "Paused" : "Ready"} />
                  </div>
                  <div className="mt-3">
                    <ProgressBar value={current.playback.position} max={current.song.duration_seconds} tone="pink" />
                    <p className="mt-1.5 text-[11px] font-semibold tabular-nums text-[#b6b0dc]">{formatRelative(current.playback.position, current.song.duration_seconds)}</p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm({ action: "skip_current", entryId: current.queueId, title: current.song.title })}>
                      <Icon name="next" size={14} /> Skip current song
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirm({ action: "remove", entryId: current.queueId, title: current.song.title })}>
                      <Icon name="trash" size={14} /> Remove
                    </button>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-[#8d86b8]">
                    Skipping or removing the current song stops it and promotes the first waiting song. Skipped songs are not counted as played.
                  </p>
                </div>
              ) : (
                <EmptyState icon="music" title="Nothing playing" text="Add songs or wait for the customer to request one. The next waiting song starts automatically." />
              )}
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={
          confirm?.action === "skip_current"
            ? "Skip the current song?"
            : confirm?.action === "remove"
              ? "Remove this song?"
              : "Remove this song from the queue?"
        }
        message={
          confirm?.action === "skip_current" ? (
            <>Skip <b className="text-white">{confirm.title}</b> and start the next waiting song?</>
          ) : (
            <>Remove <b className="text-white">{confirm?.title}</b> from the queue? The customer's queue updates immediately.</>
          )
        }
        confirmLabel={busy ? "Working…" : confirm?.action === "skip_current" ? "Skip song" : "Remove song"}
        busy={busy}
        onConfirm={confirmAction}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
