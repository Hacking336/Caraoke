"use client";

import Link from "next/link";
import { KaraokePlayer } from "@/components/KaraokePlayer";
import { SongItem, useSing, type ListSong } from "@/components/SongItem";
import { Icon } from "@/components/Icon";
import { Badge, EmptyState, ErrorBlock, LoadingBlock, StatusBadge } from "@/components/ui";
import type { PlayerData } from "@/lib/player-types";
import { usePoll } from "@/lib/client";
import { formatElapsed, formatPrettyTime, formatTimeOnly } from "@/lib/format-extra";

type Discover = { songs: ListSong[]; popular: ListSong[]; recent: ListSong[]; recommended: ListSong[] };

type RoomInfoData = {
  context: {
    state: string;
    room: { id: number; name: string; capacity: number; hourly_rate: number; status: string; description: string | null } | null;
    reservation: { date: string; start_time: string; end_time: string; guests: number; status: string } | null;
    session: null | { id: number; started_at: string; planned_end_at: string | null; guest_count: number; current_title: string | null; queue_count: number };
  };
  profile: { phone: string | null; tier: string | null } | null;
};

export default function CustomerHomePage() {
  const player = usePoll<PlayerData>("/api/me/player", 3000);
  const discover = usePoll<Discover>("/api/me/songs?limit=6", 15000);
  const roomInfo = usePoll<RoomInfoData>("/api/me/room", 8000);
  const me = usePoll<{ user: { id: number; name: string; email: string } | null }>("/api/auth/me", 60000);
  const { sing, busyId } = useSing(() => {
    player.refresh();
    roomInfo.refresh();
  });

  const playerData = player.data ? { ...player.data, prefs: player.data.prefs } : null;
  const ctx = roomInfo.data?.context;
  const session = ctx?.session ?? null;
  const firstName = (me.data?.user?.name ?? "Singer").split(/\s+/)[0];
  const hour = Number(new Date().toLocaleString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", hour12: false }));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const discovery = discover.data;

  return (
    <div className="space-y-5">
      {/* Welcome */}
      <section className="panel viewer-bg overflow-hidden p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-pink-500 text-xl font-black text-white glow">
            {(me.data?.user?.name ?? "S").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-pink-300">Karaoke studio</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-[1.7rem]">{greeting}, {firstName}!</h1>
            <p className="mt-1 text-sm text-[#b6b0dc]">Grab the mic, pick a song and follow the lyrics as they light up.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {ctx?.room ? (
                <>
                  <Badge tone="purple"><Icon name="door" size={12} /> {ctx.room.name}</Badge>
                  <StatusBadge status={ctx.state === "active" ? "occupied" : ctx.state === "reserved" ? "reserved" : "available"} label={ctx.state === "active" ? "Your room is live" : ctx.state === "reserved" ? "Reserved for you today" : "Assigned"} />
                  {session && <span className="text-[11px] text-[#9a93c4]">Session started {formatTimeOnly(session.started_at)} · {formatElapsed(session.started_at)}</span>}
                </>
              ) : (
                <Badge tone="slate">No room assigned</Badge>
              )}
              {roomInfo.data?.profile?.tier && <StatusBadge status={roomInfo.data.profile.tier} />}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/dashboard/search" className="btn btn-pink"><Icon name="search" size={15} /> Find a song</Link>
            <Link href="/dashboard/room" className="btn btn-ghost"><Icon name="door" size={15} /> Room Info</Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Main player */}
        <div className="space-y-3 xl:col-span-2">
          {player.error && !player.data ? (
            <ErrorBlock message={player.error} onRetry={() => player.refresh()} />
          ) : (
            <KaraokePlayer
              data={playerData}
              variant="home"
              onState={(s) => player.setData(s)}
              onRefresh={() => {
                player.refresh();
                roomInfo.refresh();
              }}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#9a93c4]">The player follows your room's live queue. When your song plays, the lyrics sync to the audio.</p>
            <Link href="/dashboard/sing" className="btn btn-primary btn-sm">
              <Icon name="fullscreen" size={14} /> Open full karaoke player
            </Link>
          </div>
        </div>

        {/* Side column */}
        <div className="space-y-5">
          <section className="panel">
            <header className="flex items-center justify-between gap-2 px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">Assigned room</h2>
              <Link href="/dashboard/room" className="text-[11px] font-semibold text-violet-300 hover:underline">Details</Link>
            </header>
            <div className="p-5 pt-3 text-sm">
              {ctx?.room ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold text-white">{ctx.room.name}</span>
                    <StatusBadge status={ctx.state === "active" ? "occupied" : ctx.state === "reserved" ? "reserved" : ctx.room.status} />
                  </div>
                  <p className="text-xs text-[#9a93c4]">{ctx.room.description}</p>
                  {session ? (
                    <>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg bg-black/25 p-2.5"><p className="text-[10px] uppercase tracking-wider text-[#8d86b8]">Started</p><p className="mt-0.5 font-bold text-white">{formatTimeOnly(session.started_at)}</p></div>
                        <div className="rounded-lg bg-black/25 p-2.5"><p className="text-[10px] uppercase tracking-wider text-[#8d86b8]">Duration</p><p className="mt-0.5 font-bold text-white">{formatElapsed(session.started_at)}</p></div>
                        <div className="rounded-lg bg-black/25 p-2.5"><p className="text-[10px] uppercase tracking-wider text-[#8d86b8]">Guests</p><p className="mt-0.5 font-bold text-white">{session.guest_count} / {ctx.room.capacity}</p></div>
                        <div className="rounded-lg bg-black/25 p-2.5"><p className="text-[10px] uppercase tracking-wider text-[#8d86b8]">In queue</p><p className="mt-0.5 font-bold text-white">{session.queue_count} song{session.queue_count === 1 ? "" : "s"}</p></div>
                      </div>
                      {session.planned_end_at && <p className="text-[11px] text-[#9a93c4]">Planned end: <b className="text-white">{formatTimeOnly(session.planned_end_at)}</b></p>}
                    </>
                  ) : (
                    <p className="rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-sky-100">
                      Reserved for {ctx.reservation?.date} · {formatPrettyTime(ctx.reservation?.start_time ?? "")} – {formatPrettyTime(ctx.reservation?.end_time ?? "")}. Check in at the front desk to start singing.
                    </p>
                  )}
                </div>
              ) : (
                <EmptyState icon="door" title="No room yet" text="Start a walk-in session in an available room or reserve one for later.">
                  <Link href="/dashboard/room" className="btn btn-primary btn-sm"><Icon name="door" size={14} /> Choose a room</Link>
                </EmptyState>
              )}
            </div>
          </section>

          <section className="panel">
            <header className="flex items-center justify-between gap-2 px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">Upcoming queue</h2>
              <Link href="/dashboard/queue" className="text-[11px] font-semibold text-violet-300 hover:underline">Manage</Link>
            </header>
            <div className="space-y-2 p-4 pt-3">
              {player.data?.current && (
                <div className="flex items-center gap-2.5 rounded-xl border border-pink-400/25 bg-pink-500/[0.08] px-3 py-2.5">
                  <span className="eq shrink-0"><span /><span /><span /><span /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{player.data.current.song.title}</p>
                    <p className="truncate text-[10px] text-pink-200/80">Now singing · {player.data.current.song.artist}</p>
                  </div>
                </div>
              )}
              {(player.data?.queue ?? []).length === 0 ? (
                <p className="px-1 py-2 text-xs text-[#8d86b8]">{player.data?.current ? "No more songs waiting. Add your next song!" : "Your queue is empty. Press Sing on any song to add it."}</p>
              ) : (
                player.data!.queue.slice(0, 5).map((q) => (
                  <div key={q.queueId} className="flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-500/15 text-[10px] font-extrabold text-violet-200">{q.position}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">{q.song.title}</p>
                      <p className="truncate text-[10px] text-[#8d86b8]">{q.song.artist}{q.song.audio_status === "unavailable" ? " · no licensed audio" : ""}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="panel">
            <header className="px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">Room controls</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">Mic, volume, effects and chat</p>
            </header>
            <div className="grid grid-cols-2 gap-2 p-4 pt-3">
              <Link href="/dashboard/sing" className="panel-soft flex flex-col items-start gap-1.5 p-3 no-underline transition hover:border-violet-400/40">
                <Icon name="mic" size={17} className="text-pink-300" />
                <span className="text-xs font-bold text-white">Mic &amp; effects</span>
                <span className="text-[10px] text-[#8d86b8]">Open the singing controls</span>
              </Link>
              <Link href="/dashboard/search" className="panel-soft flex flex-col items-start gap-1.5 p-3 no-underline transition hover:border-violet-400/40">
                <Icon name="search" size={17} className="text-violet-300" />
                <span className="text-xs font-bold text-white">Request a song</span>
                <span className="text-[10px] text-[#8d86b8]">Find and queue a track</span>
              </Link>
              <Link href="/dashboard/room#chat" className="panel-soft flex flex-col items-start gap-1.5 p-3 no-underline transition hover:border-violet-400/40">
                <Icon name="message" size={17} className="text-sky-300" />
                <span className="text-xs font-bold text-white">Room chat</span>
                <span className="text-[10px] text-[#8d86b8]">Message the front desk</span>
              </Link>
              <Link href="/dashboard/room#request" className="panel-soft flex flex-col items-start gap-1.5 p-3 no-underline transition hover:border-violet-400/40">
                <Icon name="ticket" size={17} className="text-orange-300" />
                <span className="text-xs font-bold text-white">Song request</span>
                <span className="text-[10px] text-[#8d86b8]">Not in the library? Ask us</span>
              </Link>
            </div>
          </section>
        </div>
      </div>

      {/* Discovery */}
      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[0.95rem] font-bold text-white">Song discovery</h2>
            <p className="mt-0.5 text-xs text-[#9a93c4]">Popular picks and freshly added songs from the library</p>
          </div>
          <Link href="/dashboard/search" className="btn btn-ghost btn-sm"><Icon name="search" size={14} /> Search all songs</Link>
        </div>
        {discover.loading && !discovery ? (
          <LoadingBlock label="Loading songs…" />
        ) : !discovery ? (
          <ErrorBlock message={discover.error ?? "Could not load songs."} onRetry={() => discover.refresh()} />
        ) : (
          <div className="mt-4 space-y-5">
            {[
              { title: "Popular right now", items: discovery.popular },
              { title: "Recently added", items: discovery.recent },
              { title: "Recommended for you", items: discovery.recommended },
            ].map((block) => (
              <div key={block.title}>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-[#9a93c4]">{block.title}</h3>
                <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  {block.items.slice(0, 4).map((song) => (
                    <SongItem key={`${block.title}-${song.id}`} song={song} onSing={sing} singBusy={busyId === song.id} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
