"use client";

import Link from "next/link";
import { useState } from "react";
import { KaraokePlayer } from "@/components/KaraokePlayer";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, ErrorBlock, ProgressBar } from "@/components/ui";
import type { PlayerData } from "@/lib/player-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock } from "@/lib/format-extra";

export default function NowSingingPage() {
  const player = usePoll<PlayerData>("/api/me/player", 2500);
  const { toast } = useToast();
  const [confirmRemove, setConfirmRemove] = useState<null | { queueId: number; title: string }>(null);
  const [busy, setBusy] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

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

  const data = player.data;
  const current = data?.current ?? null;
  const queue = data?.queue ?? [];
  const pct = current && current.song.duration_seconds > 0 ? Math.min(100, (current.playback.position / current.song.duration_seconds) * 100) : 0;

  return (
    <div className="space-y-3">
      {player.error && !data ? (
        <ErrorBlock message={player.error} onRetry={() => player.refresh()} />
      ) : (
        <KaraokePlayer data={data} variant="full" onState={(s) => player.setData(s)} onRefresh={() => player.refresh()} />
      )}

      {/* Queue drawer toggle */}
      <div className="mx-auto w-full max-w-[1720px]">
        <button
          type="button"
          className="panel flex w-full items-center gap-3 px-4 py-3 text-left transition hover:border-violet-400/40"
          onClick={() => setQueueOpen((o) => !o)}
          aria-expanded={queueOpen}
          aria-controls="stage-queue-panel"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-200">
            <Icon name="list" size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-white">My queue</span>
            <span className="block truncate text-[11px] text-[#9a93c4]">
              {current ? `Now singing: ${current.song.title}` : "Nothing playing"} · {queue.length} waiting
            </span>
          </span>
          <Badge tone="purple">{queue.length} waiting</Badge>
          <Icon name={queueOpen ? "chevronDown" : "chevronRight"} size={16} className="shrink-0 text-[#b6b0dc]" />
        </button>

        {queueOpen && (
          <section id="stage-queue-panel" className="panel mt-2 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">My queue</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">updates live</p>
              </div>
              <Link href="/dashboard/search" className="btn btn-ghost btn-sm">
                <Icon name="plus" size={14} /> Add another song
              </Link>
            </div>

            {current ? (
              <div className="mt-3 rounded-xl border border-pink-400/25 bg-pink-500/[0.07] p-3">
                <p className="text-[0.65rem] font-bold uppercase tracking-[0.14em] text-pink-300">Now singing</p>
                <div className="mt-2 flex items-center gap-2.5">
                  <Artwork song={current.song} size={42} rounded="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{current.song.title}</p>
                    <p className="truncate text-[11px] text-pink-200/85">{current.song.artist}</p>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <ProgressBar value={pct} max={100} tone="pink" className="flex-1" />
                  <span className="text-[10px] font-semibold tabular-nums text-[#b6b0dc]">{formatClock(current.playback.position)} / {formatClock(current.song.duration_seconds)}</span>
                </div>
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed border-violet-400/20 px-3 py-4 text-center text-xs text-[#8d86b8]">Nothing playing. Pick a song and press Sing.</p>
            )}

            <ol className="mt-3 grid grid-cols-1 gap-1.5 lg:grid-cols-2">
              {queue.map((q) => (
                <li key={q.queueId} className="flex items-center gap-2.5 rounded-xl bg-black/20 px-2.5 py-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-[10px] font-extrabold text-violet-200">{q.position}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{q.song.title}</p>
                    <p className="truncate text-[10px] text-[#8d86b8]">{q.song.artist} · {formatClock(q.song.duration_seconds)}{q.song.audio_status === "unavailable" ? " · no licensed audio" : ""}</p>
                  </div>
                  <button type="button" className="icon-btn" title="Remove from queue" aria-label={`Remove ${q.song.title} from queue`} onClick={() => setConfirmRemove({ queueId: q.queueId, title: q.song.title })}>
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ol>
            {queue.length === 0 && (
              <p className="mt-3 text-center text-[11px] text-[#8d86b8]">
                {current ? "Queue is empty after this song. Add another song to keep singing." : "Your queue is empty. Search for a song and press Sing."}
              </p>
            )}

            <ul className="mt-4 grid grid-cols-1 gap-2 border-t border-violet-400/10 pt-3 text-[11px] leading-relaxed text-[#b6b0dc] sm:grid-cols-2">
              <li className="flex gap-2"><Icon name="sparkles" size={14} className="mt-0.5 shrink-0 text-pink-300" /> The active lyric line glows pink and the next words light up with the audio.</li>
              <li className="flex gap-2"><Icon name="mic" size={14} className="mt-0.5 shrink-0 text-violet-300" /> Press Enable microphone to allow mic access. Singing works without it.</li>
              <li className="flex gap-2"><Icon name="fullscreen" size={14} className="mt-0.5 shrink-0 text-sky-300" /> Full-screen mode gives the biggest karaoke screen. Press Escape to exit.</li>
              <li className="flex gap-2"><Icon name="clock" size={14} className="mt-0.5 shrink-0 text-orange-300" /> When a song ends, history is saved and the next song loads. Use Next to skip.</li>
            </ul>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title="Remove this song from your queue?"
        message={<>Remove <b className="text-white">{confirmRemove?.title}</b> from the waiting queue? The karaoke player is not interrupted.</>}
        confirmLabel={busy ? "Removing…" : "Remove song"}
        busy={busy}
        onConfirm={removePending}
        onClose={() => setConfirmRemove(null)}
      />
    </div>
  );
}
