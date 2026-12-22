"use client";

import Link from "next/link";
import { useState } from "react";
import { KaraokePlayer } from "@/components/KaraokePlayer";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, ErrorBlock, PageHeader, ProgressBar } from "@/components/ui";
import type { PlayerData } from "@/lib/player-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock } from "@/lib/format-extra";

export default function NowSingingPage() {
  const player = usePoll<PlayerData>("/api/me/player", 2500);
  const { toast } = useToast();
  const [confirmRemove, setConfirmRemove] = useState<null | { queueId: number; title: string }>(null);
  const [busy, setBusy] = useState(false);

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
    <div className="space-y-5">
      <PageHeader
        title="Now Singing"
        subtitle="Your karaoke stage. Follow the highlighted lyrics while the music plays, or go full-screen for the real stage feel."
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {player.error && !data ? (
            <ErrorBlock message={player.error} onRetry={() => player.refresh()} />
          ) : (
            <KaraokePlayer data={data} variant="full" onState={(s) => player.setData(s)} onRefresh={() => player.refresh()} />
          )}
        </div>

        <div className="space-y-5">
          <section className="panel">
            <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Room queue</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">{data?.room ? data.room.name : "No room"} · updates live</p>
              </div>
              <Badge tone="purple">{queue.length} waiting</Badge>
            </header>
            <div className="p-4 pt-3">
              {current ? (
                <div className="rounded-xl border border-pink-400/25 bg-pink-500/[0.07] p-3">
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
                <p className="rounded-xl border border-dashed border-violet-400/20 px-3 py-4 text-center text-xs text-[#8d86b8]">Nothing playing. Pick a song and press Sing.</p>
              )}

              <ol className="mt-3 space-y-1.5">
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
              {queue.length === 0 && current && (
                <p className="mt-3 text-center text-[11px] text-[#8d86b8]">Queue is empty after this song.</p>
              )}
              <Link href="/dashboard/search" className="btn btn-ghost btn-sm mt-3 w-full">
                <Icon name="plus" size={14} /> Add another song
              </Link>
            </div>
          </section>

          <section className="panel p-5">
            <h2 className="text-[0.95rem] font-bold text-white">Singing tips</h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#b6b0dc]">
              <li className="flex gap-2.5"><Icon name="sparkles" size={15} className="mt-0.5 shrink-0 text-pink-300" /> The active lyric line glows pink and the next words light up as the audio reaches their timestamp.</li>
              <li className="flex gap-2.5"><Icon name="mic" size={15} className="mt-0.5 shrink-0 text-violet-300" /> Press <b className="text-white">Enable microphone</b> to allow mic access. Your browser asks for permission; singing still works without it.</li>
              <li className="flex gap-2.5"><Icon name="fullscreen" size={15} className="mt-0.5 shrink-0 text-sky-300" /> Use full-screen mode for bigger lyrics — it works on phones and tablets too.</li>
              <li className="flex gap-2.5"><Icon name="clock" size={15} className="mt-0.5 shrink-0 text-orange-300" /> When a song ends, play history is saved automatically and the next song loads. You can also skip with Next.</li>
            </ul>
          </section>
        </div>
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
