"use client";

import Link from "next/link";
import { useState } from "react";
import { Artwork } from "@/components/Artwork";
import { RevenueChart } from "@/components/Charts";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorBlock,
  LiveBadge,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  StatCard,
  StatusBadge,
} from "@/components/ui";
import type { ActivityItem, OverviewData } from "@/lib/admin-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatElapsed, formatPeso, formatRelative, relativeTime } from "@/lib/format-extra";

const ACTIVITY_META: Record<string, { icon: string; tone: string }> = {
  check_in: { icon: "userPlus", tone: "bg-emerald-400/15 text-emerald-300" },
  room_checked_out: { icon: "door", tone: "bg-slate-400/15 text-slate-300" },
  reservation_created: { icon: "calendar", tone: "bg-sky-400/15 text-sky-300" },
  reservation_approved: { icon: "calendar", tone: "bg-sky-400/15 text-sky-300" },
  reservation_rejected: { icon: "ban", tone: "bg-rose-500/15 text-rose-300" },
  reservation_cancelled: { icon: "ban", tone: "bg-rose-500/15 text-rose-300" },
  reservation_updated: { icon: "calendar", tone: "bg-sky-400/15 text-sky-300" },
  song_added: { icon: "list", tone: "bg-violet-500/15 text-violet-300" },
  queue_reordered: { icon: "list", tone: "bg-violet-500/15 text-violet-300" },
  song_removed: { icon: "trash", tone: "bg-rose-500/15 text-rose-300" },
  song_skipped: { icon: "next", tone: "bg-rose-500/15 text-rose-300" },
  song_played: { icon: "music", tone: "bg-pink-500/15 text-pink-300" },
  payment_received: { icon: "creditCard", tone: "bg-orange-400/15 text-orange-300" },
  room_reserved: { icon: "calendar", tone: "bg-sky-400/15 text-sky-300" },
  room_status: { icon: "rooms", tone: "bg-violet-500/15 text-violet-300" },
  maintenance: { icon: "settings", tone: "bg-orange-400/15 text-orange-300" },
  song_created: { icon: "library", tone: "bg-violet-500/15 text-violet-300" },
  song_updated: { icon: "library", tone: "bg-violet-500/15 text-violet-300" },
  song_deleted: { icon: "trash", tone: "bg-rose-500/15 text-rose-300" },
  song_activated: { icon: "library", tone: "bg-emerald-400/15 text-emerald-300" },
  song_deactivated: { icon: "library", tone: "bg-slate-400/15 text-slate-300" },
  inventory_added: { icon: "box", tone: "bg-violet-500/15 text-violet-300" },
  inventory_updated: { icon: "box", tone: "bg-violet-500/15 text-violet-300" },
  user_updated: { icon: "shield", tone: "bg-sky-400/15 text-sky-300" },
  settings_updated: { icon: "settings", tone: "bg-violet-500/15 text-violet-300" },
  song_request_created: { icon: "message", tone: "bg-violet-500/15 text-violet-300" },
  song_request_updated: { icon: "message", tone: "bg-violet-500/15 text-violet-300" },
};

export function ActivityList({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) return <EmptyState icon="history" title="No activity yet" text="Actions across the studio appear here." />;
  return (
    <ul className="scrollbar-thin max-h-[380px] space-y-1 overflow-y-auto pr-1">
      {items.map((a) => {
        const meta = ACTIVITY_META[a.type] ?? { icon: "info", tone: "bg-violet-500/15 text-violet-300" };
        return (
          <li key={a.id} className="flex items-start gap-3 rounded-xl px-2 py-2 transition hover:bg-white/[0.03]">
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}>
              <Icon name={meta.icon} size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.82rem] leading-snug text-[#e4e0f7]">{a.message}</p>
              <p className="mt-0.5 text-[11px] text-[#8d86b8]">
                {relativeTime(a.created_at)}
                {a.room_name ? ` · ${a.room_name}` : ""}
                {a.is_demo ? " · sample" : ""}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function deltaOf(cur: number, prev: number): number | null {
  if (prev <= 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

export default function AdminOverviewPage() {
  const { data, error, loading, refresh } = usePoll<OverviewData>("/api/admin/overview", 5000);
  const { toast } = useToast();
  const [confirm, setConfirm] = useState<null | { action: "remove" | "move_next"; entryId: number; title: string }>(null);
  const [busy, setBusy] = useState(false);

  const runQueueAction = async () => {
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

  if (loading && !data) {
    return (
      <div className="panel">
        <LoadingBlock label="Loading dashboard data…" />
      </div>
    );
  }
  if (error && !data) return <ErrorBlock message={error} onRetry={() => refresh()} />;
  if (!data) return null;

  const { stats, rooms, queue, popular, activity, nowPlaying } = data;
  const activeRooms = rooms.filter((r) => r.is_active);
  const maxPlays = Math.max(1, ...popular.map((p) => p.plays));
  const nowMs = Date.now();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard"
        subtitle={`Business overview for ${new Date(stats.today + "T00:00:00+08:00").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila" })}`}
        actions={
          <>
            <LiveBadge />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
              <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <Link href="/admin/now-playing" className="btn btn-primary btn-sm">
              <Icon name="music" size={14} /> Now Playing
            </Link>
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Rooms"
          value={`${stats.activeRooms} / ${stats.totalRooms}`}
          sub={`${stats.activeSessions} live session${stats.activeSessions === 1 ? "" : "s"} · ${stats.queuedSongs} songs waiting`}
          icon="rooms"
          tone="purple"
        />
        <StatCard
          label="Songs Sung Today"
          value={stats.songsToday}
          sub="Completed plays saved in play history"
          icon="music"
          tone="pink"
          delta={{ value: deltaOf(stats.songsToday, stats.songsYesterday) }}
        />
        <StatCard
          label="Customers Today"
          value={stats.customersToday}
          sub="Checked in or reserved for today"
          icon="users"
          tone="blue"
          delta={{ value: deltaOf(stats.customersToday, stats.customersYesterday) }}
        />
        <StatCard
          label="Revenue Today"
          value={formatPeso(stats.revenueToday)}
          sub="Completed payments, Philippine pesos"
          icon="creditCard"
          tone="orange"
          delta={{ value: deltaOf(stats.revenueToday, stats.revenueYesterday) }}
        />
      </div>

      {(stats.pendingReservations > 0 || stats.pendingRequests > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-xs text-amber-100">
          <Icon name="alert" size={15} className="text-amber-300" />
          <span className="font-semibold">Needs attention:</span>
          {stats.pendingReservations > 0 && (
            <Link href="/admin/reservations" className="badge badge-amber hover:brightness-125">
              {stats.pendingReservations} pending reservation{stats.pendingReservations === 1 ? "" : "s"}
            </Link>
          )}
          {stats.pendingRequests > 0 && (
            <Link href="/admin/songs" className="badge badge-amber hover:brightness-125">
              {stats.pendingRequests} song request{stats.pendingRequests === 1 ? "" : "s"}
            </Link>
          )}
        </div>
      )}

      {/* Revenue + popular */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="panel xl:col-span-2">
          <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-orange-400/15 text-orange-300">
                <Icon name="chart" size={17} />
              </span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Revenue Overview</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Daily, weekly, monthly and yearly revenue from completed payments</p>
              </div>
            </div>
          </header>
          <div className="p-5 pt-4">
            <RevenueChart initial={data.revenue} />
          </div>
        </section>

        <section className="panel">
          <header className="flex items-center justify-between px-5 pt-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-pink-500/15 text-pink-300">
                <Icon name="star" size={17} />
              </span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Popular Songs</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Ranked by real play history</p>
              </div>
            </div>
          </header>
          <div className="space-y-3 p-5 pt-4">
            {popular.length === 0 ? (
              <EmptyState icon="music" title="No plays yet" text="Play history appears after songs finish." />
            ) : (
              popular.map((p) => (
                <div key={p.songId} className="flex items-center gap-3">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${p.rank <= 3 ? "bg-gradient-to-br from-pink-500 to-violet-600 text-white" : "bg-white/5 text-[#9a93c4]"}`}>
                    {p.rank}
                  </span>
                  <Artwork song={{ id: p.songId, title: p.title, artist: p.artist, artwork_url: p.artwork_url, has_artwork: p.has_artwork }} size={42} rounded="rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.82rem] font-bold text-white">{p.title}</p>
                    <p className="truncate text-[11px] text-[#9a93c4]">{p.artist}</p>
                    <ProgressBar value={p.plays} max={maxPlays} tone="pink" className="mt-1.5" />
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-extrabold text-pink-200">{p.plays}</p>
                    <p className="text-[10px] text-[#8d86b8]">plays</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Room status + activity */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="panel xl:col-span-2">
          <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
                <Icon name="rooms" size={17} />
              </span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Room Status</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Live view of all {rooms.length} karaoke rooms · click a room to manage it</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["available", "occupied", "reserved", "maintenance"] as const).map((s) => (
                <StatusBadge key={s} status={s} />
              ))}
            </div>
          </header>
          <div className="grid grid-cols-1 gap-3 p-5 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => {
              const accent =
                !room.is_active
                  ? "border-slate-400/15"
                  : room.status === "occupied"
                    ? "border-pink-400/25"
                    : room.status === "available"
                      ? "border-emerald-400/25"
                      : room.status === "reserved"
                        ? "border-sky-400/25"
                        : "border-orange-400/25";
              const pct = room.current && room.current.duration_seconds > 0 ? Math.min(100, (room.current.position / room.current.duration_seconds) * 100) : 0;
              return (
                <Link
                  key={room.id}
                  href={`/admin/rooms/${room.id}`}
                  className={`group flex flex-col rounded-xl border bg-black/25 p-3.5 no-underline transition hover:bg-violet-500/[0.08] ${accent}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-white">{room.name}</span>
                    {room.is_active ? <StatusBadge status={room.status} /> : <Badge tone="slate">Inactive</Badge>}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[#9a93c4]">
                    {room.session ? `${room.session.customer_name} · ${room.session.guest_count}/${room.capacity} guests` : `Capacity ${room.capacity} · ${formatPeso(room.hourly_rate)}/hr`}
                  </p>
                  {room.current ? (
                    <>
                      <p className="mt-2 truncate text-xs font-semibold text-pink-200">{room.current.title}</p>
                      <ProgressBar value={pct} max={100} tone="pink" className="mt-1.5" />
                      <p className="mt-1 text-[10px] text-[#8d86b8]">{room.queueCount} waiting · {formatRelative(room.current.position, room.current.duration_seconds)}</p>
                    </>
                  ) : (
                    <p className="mt-2 text-[11px] text-[#8d86b8]">{room.session ? "No song playing" : room.status === "maintenance" ? "Under maintenance" : "Ready for guests"}</p>
                  )}
                  {room.session && (
                    <p className="mt-1 flex items-center gap-1 text-[10px] text-[#8d86b8]">
                      <Icon name="clock" size={11} /> {formatElapsed(room.session.started_at, nowMs)} in session
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <header className="flex items-center justify-between px-5 pt-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
                <Icon name="history" size={17} />
              </span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Recent Activity</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Newest events across the studio</p>
              </div>
            </div>
          </header>
          <div className="p-3 pt-2 sm:p-4 sm:pt-2">
            <ActivityList items={activity} />
          </div>
        </section>
      </div>

      {/* Active rooms + upcoming queue */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="panel xl:col-span-2">
          <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-pink-500/15 text-pink-300">
                <Icon name="door" size={17} />
              </span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Active Rooms</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Rooms with a live session and their current song</p>
              </div>
            </div>
            <Link href="/admin/rooms" className="btn btn-ghost btn-sm">
              All rooms <Icon name="chevronRight" size={13} />
            </Link>
          </header>
          <div className="space-y-3 p-5 pt-4">
            {nowPlaying.length === 0 ? (
              <EmptyState icon="door" title="No active sessions" text="When customers check in, their rooms and songs show up here." />
            ) : (
              nowPlaying.map((s) => {
                const c = s.current;
                const pct = c && c.duration_seconds > 0 ? Math.min(100, (c.position / c.duration_seconds) * 100) : 0;
                return (
                  <div key={s.sessionId} className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-400/10 bg-black/20 p-3.5 sm:flex-nowrap">
                    <Artwork song={{ title: c?.title ?? s.roomName, artist: c?.artist, has_artwork: 0 }} size={52} rounded="rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-white">{s.roomName}</span>
                        <StatusBadge status="occupied" />
                        <span className="text-[11px] text-[#9a93c4]">{s.customerName} · {s.guestCount} guests</span>
                      </div>
                      {c ? (
                        <>
                          <p className="mt-1 truncate text-xs font-semibold text-pink-200">{c.title} <span className="font-normal text-[#9a93c4]">· {c.artist}</span></p>
                          <div className="mt-1.5 flex items-center gap-2">
                            <ProgressBar value={pct} max={100} tone="pink" className="flex-1" />
                            <span className="shrink-0 text-[10px] font-semibold tabular-nums text-[#b6b0dc]">{formatRelative(c.position, c.duration_seconds)}</span>
                            <StatusBadge status={c.state === "paused" ? "paused" : c.state === "playing" ? "playing" : "stopped"} label={c.state === "playing" ? "Playing" : c.state === "paused" ? "Paused" : "Ready"} />
                          </div>
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-[#8d86b8]">No song playing · {s.queueCount} in queue</p>
                      )}
                      <p className="mt-1 flex items-center gap-1 text-[10px] text-[#8d86b8]">
                        <Icon name="clock" size={11} /> Session {formatElapsed(s.startedAt, nowMs)} · started {relativeTime(s.startedAt)}
                      </p>
                    </div>
                    <Link href={`/admin/rooms/${s.roomId}`} className="btn btn-ghost btn-sm shrink-0">
                      View Room
                    </Link>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="panel">
          <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
                <Icon name="list" size={17} />
              </span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Upcoming Song Queue</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Pending requests across all rooms</p>
              </div>
            </div>
            <Link href="/admin/queue" className="btn btn-ghost btn-sm">
              Manage
            </Link>
          </header>
          <div className="space-y-2 p-4 pt-3">
            {queue.length === 0 ? (
              <EmptyState icon="list" title="Queue is empty" text="Songs added by customers appear here in real time." />
            ) : (
              queue.slice(0, 8).map((q) => (
                <div key={q.queueId} className="flex items-center gap-2.5 rounded-xl border border-violet-400/10 bg-black/20 px-3 py-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-[11px] font-extrabold text-violet-200">#{q.position}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">
                      {q.title} <span className="font-normal text-[#9a93c4]">· {q.artist}</span>
                    </p>
                    <p className="truncate text-[10px] text-[#8d86b8]">
                      {q.requestedByName} · {q.roomName} · {q.audio_status === "unavailable" ? "No licensed audio" : "Playable"}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Move to next"
                    aria-label={`Move ${q.title} to next`}
                    onClick={async () => {
                      try {
                        const res = await api<{ message?: string }>("/api/admin/queue", { method: "POST", body: { action: "move_next", entryId: q.queueId } });
                        toast(res.message ?? "Queue updated.", "success");
                        refresh();
                      } catch (err) {
                        toast(errorMessage(err), "error");
                      }
                    }}
                  >
                    <Icon name="arrowUp" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Remove from queue"
                    aria-label={`Remove ${q.title} from queue`}
                    onClick={() => setConfirm({ action: "remove", entryId: q.queueId, title: q.title })}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.action === "remove" ? "Remove this song from the queue?" : "Move this song next?"}
        message={
          confirm?.action === "remove" ? (
            <>Remove <b className="text-white">{confirm.title}</b> from the room queue? The customer sees the change immediately.</>
          ) : (
            <>Move <b className="text-white">{confirm?.title}</b> to the next position?</>
          )
        }
        confirmLabel={confirm?.action === "remove" ? "Remove song" : "Move to next"}
        busy={busy}
        onConfirm={runQueueAction}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
