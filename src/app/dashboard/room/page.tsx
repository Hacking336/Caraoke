"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, Field, LiveBadge, LoadingBlock, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatDateTime, formatDuration, formatElapsed, formatPeso, formatPrettyDate, formatPrettyTime, formatTimeOnly } from "@/lib/format-extra";

type RoomRow = { id: number; name: string; capacity: number; hourly_rate: number; status: string; is_active: number; description: string | null };
type ReservationLite = {
  id: number; room_id: number; room_name: string; date: string; start_time: string; end_time: string; guests: number; status: string; payment_status: string; notes: string | null; created_at: string;
};
type RoomInfoData = {
  today: string;
  context: {
    state: string;
    room: RoomRow | null;
    reservation: { id: number; room_id: number; date: string; start_time: string; end_time: string; guests: number; status: string; payment_status: string; notes: string | null } | null;
    session: null | { id: number; started_at: string; planned_end_at: string | null; guest_count: number; reservation_id: number | null; current_title: string | null; queue_count: number };
  };
  availableRooms: RoomRow[];
  bookableRooms: RoomRow[];
  myReservations: ReservationLite[];
  profile: { phone: string | null; tier: string | null } | null;
  canStartWalkIn: boolean;
  policies: { reservation_min_hours: number; reservation_max_advance_days: number; reservation_requires_approval: boolean; reservation_cancel_hours: number; max_advance_date: string };
};

type ChatData = { room: { id: number; name: string } | null; messages: { id: number; message: string; created_at: string; user_id: number; user_name: string; role: string }[] };
type SongReq = { id: number; title: string; artist: string; notes: string | null; status: string; created_at: string; reviewed_at: string | null };

export default function RoomInfoPage() {
  const { toast } = useToast();
  const room = usePoll<RoomInfoData>("/api/me/room", 4000);
  const chat = usePoll<ChatData>("/api/me/chat", 3000);
  const requests = usePoll<{ requests: SongReq[] }>("/api/me/requests", 6000);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const data = room.data;
  const ctx = data?.context;
  const session = ctx?.session ?? null;

  // Walk-in
  const [guestInputs, setGuestInputs] = useState<Record<number, string>>({});
  const [startingRoom, setStartingRoom] = useState<number | null>(null);

  const startSession = async (r: RoomRow) => {
    setStartingRoom(r.id);
    try {
      const res = await api<{ message?: string }>("/api/me/room", { method: "POST", body: { action: "start_session", roomId: r.id, guests: Number(guestInputs[r.id] ?? 2) } });
      toast(res.message ?? "Session started.", "success");
      await room.refresh();
      chat.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setStartingRoom(null);
    }
  };

  // Reservation form
  const [resForm, setResForm] = useState({ room_id: "", date: "", start_time: "19:00", end_time: "21:00", guests: "2", notes: "" });
  const [resBusy, setResBusy] = useState(false);
  useEffect(() => {
    if (data && !resForm.date) {
      setResForm((f) => ({ ...f, date: data.today, room_id: f.room_id || String(data.bookableRooms[0]?.id ?? "") }));
    }
  }, [data, resForm.date]);
  const [cancelTarget, setCancelTarget] = useState<ReservationLite | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  const submitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resForm.room_id) return toast("Please choose a room.", "error");
    if (!resForm.date) return toast("Please choose a date.", "error");
    if (resForm.end_time <= resForm.start_time) return toast("End time must be after start time.", "error");
    setResBusy(true);
    try {
      const res = await api<{ message?: string }>("/api/me/reservations", {
        method: "POST",
        body: { room_id: Number(resForm.room_id), date: resForm.date, start_time: resForm.start_time, end_time: resForm.end_time, guests: Number(resForm.guests), notes: resForm.notes },
      });
      toast(res.message ?? "Reservation saved.", "success");
      setResForm((f) => ({ ...f, notes: "" }));
      await room.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setResBusy(false);
    }
  };

  const cancelReservation = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/me/reservations/${cancelTarget.id}`, { method: "PATCH", body: { action: "cancel" } });
      toast(res.message ?? "Reservation cancelled.", "success");
      setCancelTarget(null);
      await room.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setCancelBusy(false);
    }
  };

  // Song request
  const [reqForm, setReqForm] = useState({ title: "", artist: "", notes: "" });
  const [reqBusy, setReqBusy] = useState(false);
  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqForm.title.trim() || !reqForm.artist.trim()) return toast("Song title and artist are required.", "error");
    setReqBusy(true);
    try {
      const res = await api<{ message?: string }>("/api/me/requests", { method: "POST", body: reqForm });
      toast(res.message ?? "Request submitted.", "success");
      setReqForm({ title: "", artist: "", notes: "" });
      await requests.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setReqBusy(false);
    }
  };

  // Chat
  const [chatText, setChatText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const messages = chat.data?.messages ?? [];
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    setChatBusy(true);
    try {
      await api("/api/me/chat", { method: "POST", body: { message: chatText.trim() } });
      setChatText("");
      await chat.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setChatBusy(false);
    }
  };

  if (room.error && !data) {
    return <div className="panel p-5"><ErrorBlock message={room.error} onRetry={() => room.refresh()} /></div>;
  }
  if (!data || !ctx) {
    return <div className="panel"><LoadingBlock label="Loading your room info…" /></div>;
  }

  const nowMs = Date.now() + (tick ? 0 : 0); // tick keeps the duration fresh every second
  const remainingSeconds = session?.planned_end_at ? Math.max(0, Math.floor((new Date(session.planned_end_at).getTime() - Date.now()) / 1000)) : null;
  const myReservations = data.myReservations ?? [];
  const myRequests = requests.data?.requests ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Room Info"
        subtitle="Your assigned room, walk-in sessions, reservations, song requests and room chat."
        actions={
          <>
            <LiveBadge />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => room.refresh()}><Icon name="refresh" size={14} className={room.loading ? "animate-spin" : ""} /> Refresh</button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* Assigned room */}
          <section className="panel viewer-bg overflow-hidden p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-pink-300">Your assigned room</p>
                <h2 className="mt-1 text-2xl font-black tracking-tight text-white">{ctx.room ? ctx.room.name : "No room assigned yet"}</h2>
                {ctx.room?.description && <p className="mt-1 text-sm text-[#b6b0dc]">{ctx.room.description}</p>}
              </div>
              {ctx.room && (
                <div className="flex flex-wrap gap-2">
                  <StatusBadge status={ctx.state === "active" ? "occupied" : ctx.state === "reserved" ? "reserved" : ctx.room.status} label={ctx.state === "active" ? "Your session is live" : ctx.state === "reserved" ? "Reserved for you" : ctx.room.status} />
                  <Badge tone="blue"><Icon name="users" size={12} /> {ctx.room.capacity} seats</Badge>
                  <Badge tone="orange">{formatPeso(ctx.room.hourly_rate)}/hr</Badge>
                </div>
              )}
            </div>

            {ctx.state === "active" && ctx.room && session ? (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-violet-400/10 bg-black/25 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8d86b8]">Session started</p>
                    <p className="mt-1 text-sm font-bold text-white">{formatTimeOnly(session.started_at)}</p>
                    <p className="text-[11px] text-[#9a93c4]">{formatDateTime(session.started_at)}</p>
                  </div>
                  <div className="rounded-xl border border-violet-400/10 bg-black/25 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8d86b8]">Session duration</p>
                    <p className="mt-1 text-sm font-bold text-white">{formatElapsed(session.started_at, nowMs)}</p>
                    <p className="text-[11px] text-[#9a93c4]">Elapsed time</p>
                  </div>
                  <div className="rounded-xl border border-violet-400/10 bg-black/25 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8d86b8]">Session end</p>
                    {session.planned_end_at ? (
                      <>
                        <p className="mt-1 text-sm font-bold text-white">{formatTimeOnly(session.planned_end_at)}</p>
                        <p className="text-[11px] text-[#9a93c4]">{remainingSeconds !== null ? `${formatDuration(remainingSeconds)} remaining` : "Planned end"}</p>
                      </>
                    ) : (
                      <>
                        <p className="mt-1 text-sm font-bold text-white">Open session</p>
                        <p className="text-[11px] text-[#9a93c4]">No fixed end time</p>
                      </>
                    )}
                  </div>
                  <div className="rounded-xl border border-violet-400/10 bg-black/25 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8d86b8]">Occupancy</p>
                    <p className="mt-1 text-sm font-bold text-white">{session.guest_count} / {ctx.room.capacity} guests</p>
                    <p className="text-[11px] text-[#9a93c4]">Your group</p>
                  </div>
                  <div className="rounded-xl border border-violet-400/10 bg-black/25 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8d86b8]">Current song</p>
                    <p className="mt-1 truncate text-sm font-bold text-pink-200">{session.current_title ?? "Nothing playing"}</p>
                    <p className="text-[11px] text-[#9a93c4]">{session.queue_count} waiting in queue</p>
                  </div>
                  <div className="rounded-xl border border-violet-400/10 bg-black/25 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8d86b8]">Reservation</p>
                    <p className="mt-1 text-sm font-bold text-white">{session.reservation_id ? `#${session.reservation_id}` : "Walk-in"}</p>
                    <p className="text-[11px] text-[#9a93c4]">{ctx.reservation ? `${formatPrettyTime(ctx.reservation.start_time)} – ${formatPrettyTime(ctx.reservation.end_time)}` : "No linked booking"}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/dashboard/sing" className="btn btn-pink"><Icon name="mic" size={15} /> Open Now Singing</Link>
                  <Link href="/dashboard/queue" className="btn btn-ghost"><Icon name="list" size={15} /> View queue</Link>
                  <Link href="/dashboard/search" className="btn btn-ghost"><Icon name="plus" size={15} /> Add a song</Link>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-[#8d86b8]">When you are done, the front desk completes checkout and records the payment. Your room then becomes available for the next guests.</p>
              </>
            ) : ctx.state === "reserved" && ctx.room && ctx.reservation ? (
              <div className="mt-4 rounded-2xl border border-sky-400/25 bg-sky-400/[0.07] p-4">
                <p className="text-sm font-bold text-sky-100">You&apos;re booked for {formatPrettyDate(ctx.reservation.date)}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#bcd9ea]">
                  {ctx.room.name} · {formatPrettyTime(ctx.reservation.start_time)} – {formatPrettyTime(ctx.reservation.end_time)} · {ctx.reservation.guests} guests · Status: {ctx.reservation.status}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[#9a93c4]">Check in at the front desk when you arrive. After the staff checks you in, the karaoke player, queue and room chat unlock here automatically.</p>
                <Link href="/dashboard/search" className="btn btn-ghost btn-sm mt-3"><Icon name="search" size={14} /> Browse songs while you wait</Link>
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState icon="door" title="You don't have an active room" text="Start a walk-in session in an available room below, or reserve a room for later. A reservation is confirmed by staff before it becomes your assigned room." />
              </div>
            )}
          </section>

          {/* Walk-in start */}
          {data.canStartWalkIn && (
            <section className="panel">
              <header className="flex items-start gap-3 px-5 pt-5">
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300"><Icon name="door" size={17} /></span>
                <div>
                  <h2 className="text-[0.95rem] font-bold text-white">Start a walk-in session</h2>
                  <p className="mt-0.5 text-xs text-[#9a93c4]">Pick an available room. It becomes your assigned room and the karaoke player unlocks immediately.</p>
                </div>
              </header>
              <div className="p-5 pt-4">
                {data.availableRooms.length === 0 ? (
                  <EmptyState icon="clock" title="No rooms are free right now" text="All rooms are occupied, reserved or under maintenance. Reserve a room for later using the form below." />
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {data.availableRooms.map((r) => (
                      <div key={r.id} className="rounded-xl border border-emerald-400/20 bg-black/25 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-extrabold text-white">{r.name}</p>
                          <StatusBadge status="available" />
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#9a93c4]">{r.description || "Karaoke room"}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Badge tone="blue">{r.capacity} seats</Badge>
                          <Badge tone="orange">{formatPeso(r.hourly_rate)}/hr</Badge>
                        </div>
                        <div className="mt-3 flex items-end gap-2">
                          <label className="block w-24">
                            <span className="label">Guests</span>
                            <input
                              className="input input-sm"
                              type="number"
                              min={1}
                              max={r.capacity}
                              value={guestInputs[r.id] ?? "2"}
                              onChange={(e) => setGuestInputs((g) => ({ ...g, [r.id]: e.target.value }))}
                              aria-label={`Guests for ${r.name}`}
                            />
                          </label>
                          <button type="button" className="btn btn-primary btn-sm flex-1" disabled={startingRoom !== null} onClick={() => startSession(r)}>
                            {startingRoom === r.id ? <Spinner size={13} /> : <Icon name="play" size={13} />} Start session
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Reservation form */}
          <section className="panel">
            <header className="flex items-start gap-3 px-5 pt-5">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400/15 text-sky-300"><Icon name="calendar" size={17} /></span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Reserve a room</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">
                  {data.policies.reservation_requires_approval
                    ? "Requests are reviewed by staff. Approved bookings appear as reserved and can be checked in on the day."
                    : "Bookings are confirmed immediately when the room is free."}
                  {" "}Book up to {data.policies.reservation_max_advance_days} days ahead · minimum {data.policies.reservation_min_hours} hour{data.policies.reservation_min_hours === 1 ? "" : "s"}.
                </p>
              </div>
            </header>
            <form onSubmit={submitReservation} className="grid grid-cols-1 gap-4 p-5 pt-4 sm:grid-cols-2" noValidate>
              <Field label="Room">
                <select className="input" value={resForm.room_id} onChange={(e) => setResForm({ ...resForm, room_id: e.target.value })} required>
                  <option value="">Choose a room…</option>
                  {data.bookableRooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} · {r.capacity} seats · {formatPeso(r.hourly_rate)}/hr{r.status === "reserved" ? " (reserved today)" : ""}</option>
                  ))}
                </select>
              </Field>
              <Field label="Date">
                <input className="input" type="date" min={data.today} max={data.policies.max_advance_date} value={resForm.date} onChange={(e) => setResForm({ ...resForm, date: e.target.value })} required />
              </Field>
              <Field label="Start time">
                <input className="input" type="time" value={resForm.start_time} onChange={(e) => setResForm({ ...resForm, start_time: e.target.value })} required />
              </Field>
              <Field label="End time">
                <input className="input" type="time" value={resForm.end_time} onChange={(e) => setResForm({ ...resForm, end_time: e.target.value })} required />
              </Field>
              <Field label="Guests">
                <input className="input" type="number" min={1} max={30} value={resForm.guests} onChange={(e) => setResForm({ ...resForm, guests: e.target.value })} required />
              </Field>
              <Field label="Notes (optional)">
                <input className="input" value={resForm.notes} onChange={(e) => setResForm({ ...resForm, notes: e.target.value })} placeholder="Occasion, requests, etc." />
              </Field>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#8d86b8]">Free cancellation up to {data.policies.reservation_cancel_hours} hour{data.policies.reservation_cancel_hours === 1 ? "" : "s"} before an approved booking starts.</p>
                <button type="submit" className="btn btn-primary" disabled={resBusy}>
                  {resBusy ? <Spinner size={14} /> : <Icon name="calendar" size={15} />} Submit reservation
                </button>
              </div>
            </form>
          </section>

          {/* My reservations */}
          <section className="panel">
            <header className="px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">My reservations</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">Upcoming and past bookings. Staff approve requests in the admin console.</p>
            </header>
            <div className="p-5 pt-4">
              {myReservations.length === 0 ? (
                <EmptyState icon="calendar" title="No reservations yet" text="Book a room above and it will appear here with its status." />
              ) : (
                <ul className="space-y-2">
                  {myReservations.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-400/10 bg-black/20 p-3 sm:flex-nowrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-white">{r.room_name}</p>
                          <StatusBadge status={r.status} />
                          <StatusBadge status={r.payment_status} />
                        </div>
                        <p className="mt-0.5 text-xs text-[#9a93c4]">{formatPrettyDate(r.date)} · {formatPrettyTime(r.start_time)} – {formatPrettyTime(r.end_time)} · {r.guests} guests</p>
                        {r.notes && <p className="mt-0.5 text-[11px] italic text-[#8d86b8]">“{r.notes}”</p>}
                      </div>
                      {["pending", "approved"].includes(r.status) && (
                        <button type="button" className="btn btn-danger btn-sm shrink-0" onClick={() => setCancelTarget(r)}>
                          <Icon name="x" size={13} /> Cancel
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          {/* Request a song */}
          <section className="panel" id="request">
            <header className="flex items-start gap-3 px-5 pt-5">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-orange-400/15 text-orange-300"><Icon name="ticket" size={17} /></span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Request a song</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">Can&apos;t find a song in the library? Ask staff to add it.</p>
              </div>
            </header>
            <div className="p-5 pt-4">
              <form onSubmit={submitRequest} className="space-y-3" noValidate>
                <Field label="Song title"><input className="input" value={reqForm.title} onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })} placeholder="e.g. Ikaw" required /></Field>
                <Field label="Artist"><input className="input" value={reqForm.artist} onChange={(e) => setReqForm({ ...reqForm, artist: e.target.value })} placeholder="e.g. Yeng Constantino" required /></Field>
                <Field label="Notes (optional)"><input className="input" value={reqForm.notes} onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })} placeholder="Version, language, occasion" /></Field>
                <button type="submit" className="btn btn-primary w-full" disabled={reqBusy}>{reqBusy ? <Spinner size={14} /> : <Icon name="send" size={14} />} Submit request</button>
              </form>
              <div className="mt-4">
                <p className="label">My requests</p>
                {myRequests.length === 0 ? (
                  <p className="text-xs text-[#8d86b8]">No song requests yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {myRequests.map((r) => (
                      <li key={r.id} className="rounded-xl bg-black/20 px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">{r.title}</p>
                            <p className="truncate text-[11px] text-[#9a93c4]">{r.artist}</p>
                          </div>
                          <StatusBadge status={r.status} />
                        </div>
                        <p className="mt-1 text-[10px] text-[#8d86b8]">Requested {formatDateTime(r.created_at)}{r.reviewed_at ? ` · reviewed ${formatDateTime(r.reviewed_at)}` : ""}</p>
                        {r.notes && <p className="mt-0.5 text-[11px] italic text-[#8d86b8]">“{r.notes}”</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Chat */}
          <section className="panel" id="chat">
            <header className="flex items-start gap-3 px-5 pt-5">
              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon name="message" size={17} /></span>
              <div>
                <h2 className="text-[0.95rem] font-bold text-white">Room chat</h2>
                <p className="mt-0.5 text-xs text-[#9a93c4]">{ctx.room ? `${ctx.room.name} · visible to you and staff` : "Join a room to chat"}</p>
              </div>
            </header>
            <div className="p-5 pt-4">
              <div ref={chatScrollRef} className="scrollbar-thin h-56 space-y-2 overflow-y-auto rounded-xl border border-violet-400/10 bg-black/25 p-3">
                {messages.length === 0 ? (
                  <p className="pt-16 text-center text-xs text-[#8d86b8]">{ctx.room ? "No messages yet. Say hello!" : "Chat unlocks when you have an assigned room."}</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="rounded-lg bg-white/[0.04] px-3 py-2">
                      <p className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#8d86b8]">
                        <span className="font-bold text-[#c9c3e8]">{m.user_name}</span>
                        {m.role === "admin" && <Badge tone="purple">Staff</Badge>}
                        <span>· {formatTimeOnly(m.created_at)}</span>
                      </p>
                      <p className="mt-0.5 break-words text-xs text-[#e4e0f7]">{m.message}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={sendChat} className="mt-3 flex gap-2">
                <input
                  className="input input-sm"
                  placeholder={ctx.room ? "Write a message…" : "Join a room to chat"}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  disabled={!ctx.room || chatBusy}
                  maxLength={300}
                  aria-label="Chat message"
                />
                <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={!ctx.room || chatBusy || !chatText.trim()}>
                  {chatBusy ? <Spinner size={13} /> : <Icon name="send" size={14} />} Send
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel this reservation?"
        message={cancelTarget ? <>Cancel your booking for <b className="text-white">{cancelTarget.room_name}</b> on {formatPrettyDate(cancelTarget.date)} ({formatPrettyTime(cancelTarget.start_time)} – {formatPrettyTime(cancelTarget.end_time)})?</> : null}
        confirmLabel={cancelBusy ? "Cancelling…" : "Cancel reservation"}
        cancelLabel="Keep booking"
        busy={cancelBusy}
        onConfirm={cancelReservation}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}
