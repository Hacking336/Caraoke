"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Artwork } from "@/components/Artwork";
import { Icon } from "@/components/Icon";
import { RoomFormModal, type RoomFormRoom } from "@/components/RoomFormModal";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, Field, LiveBadge, LoadingBlock, Modal, PageHeader, ProgressBar, Spinner, StatusBadge } from "@/components/ui";
import type { AdminRoom, QueueAdminData } from "@/lib/admin-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock, formatDateTime, formatElapsed, formatPeso, formatRelative, formatTimeOnly, relativeTime } from "@/lib/format-extra";

type RoomHistory = {
  id: number;
  customer_name: string;
  guest_count: number;
  started_at: string;
  ended_at: string | null;
  status: string;
  payment_amount: number | null;
  payment_method: string | null;
};

type PendingConfirm = { action: "skip_current" | "remove"; entryId: number; title: string };

export default function AdminRoomDetailPage() {
  const params = useParams<{ id: string }>();
  const roomId = Number(params?.id);
  const { toast } = useToast();
  const roomPoll = usePoll<{ room: AdminRoom; history: RoomHistory[] }>(`/api/admin/rooms/${roomId}`, 4000);
  const room = roomPoll.data?.room ?? null;
  const sessionId = room?.session?.id ?? null;
  const queuePoll = usePoll<QueueAdminData>(sessionId ? `/api/admin/queue?sessionId=${sessionId}` : null, 4000);

  const [editOpen, setEditOpen] = useState(false);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<null | { amount: string; method: string; note: string }>(null);

  const refreshAll = async () => {
    await roomPoll.refresh();
    await queuePoll.refresh();
  };

  const queueAction = async (action: string, entryId: number, title: string, withConfirm = false) => {
    if (withConfirm) {
      setConfirm({ action: action as PendingConfirm["action"], entryId, title });
      return;
    }
    setRowBusy(`${action}-${entryId}`);
    try {
      const res = await api<{ message?: string }>("/api/admin/queue", { method: "POST", body: { action, entryId } });
      toast(res.message ?? "Queue updated.", "success");
      await refreshAll();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setActionBusy(true);
    try {
      const res = await api<{ message?: string }>("/api/admin/queue", { method: "POST", body: { action: confirm.action, entryId: confirm.entryId } });
      toast(res.message ?? "Queue updated.", "success");
      setConfirm(null);
      await refreshAll();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setActionBusy(false);
    }
  };

  const patchRoom = async (body: Record<string, unknown>, okMessage: string) => {
    setRowBusy("room");
    try {
      const res = await api<{ message?: string }>(`/api/admin/rooms/${roomId}`, { method: "PATCH", body });
      toast(res.message ?? okMessage, "success");
      await refreshAll();
      return true;
    } catch (err) {
      toast(errorMessage(err), "error");
      return false;
    } finally {
      setRowBusy(null);
    }
  };

  const openCheckout = () => {
    if (!room?.session) return;
    const hours = Math.max(1, Math.ceil((Date.now() - new Date(room.session.started_at).getTime()) / 3600000));
    setCheckout({ amount: String(hours * room.hourly_rate), method: "cash", note: `${hours}h session` });
  };

  const submitCheckout = async () => {
    if (!checkout) return;
    const amount = Number(checkout.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      toast("Enter a valid amount.", "error");
      return;
    }
    const ok = await patchRoom({ action: "checkout", amount, method: checkout.method, note: checkout.note || undefined }, "Checked out.");
    if (ok) {
      setCheckout(null);
      toast("Session completed. Payment saved and revenue updated.", "success");
    }
  };

  const doDeactivate = async () => {
    setActionBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/admin/rooms/${roomId}`, { method: "DELETE" });
      toast(res.message ?? "Room updated.", "success");
      setDeactivateOpen(false);
      await refreshAll();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setActionBusy(false);
    }
  };

  if (roomPoll.error && !room) {
    return (
      <div className="space-y-4">
        <Link href="/admin/rooms" className="btn btn-ghost btn-sm"><Icon name="chevronLeft" size={14} /> Back to rooms</Link>
        <div className="panel p-5"><ErrorBlock message={roomPoll.error} onRetry={() => roomPoll.refresh()} /></div>
      </div>
    );
  }
  if (!room) {
    return (
      <div className="space-y-4">
        <Link href="/admin/rooms" className="btn btn-ghost btn-sm"><Icon name="chevronLeft" size={14} /> Back to rooms</Link>
        <div className="panel"><LoadingBlock label="Loading room…" /></div>
      </div>
    );
  }

  const current = queuePoll.data?.current ?? null;
  const pending = queuePoll.data?.pending ?? [];
  const nowMs = Date.now();
  const pct = current && current.song.duration_seconds > 0 ? Math.min(100, (current.playback.position / current.song.duration_seconds) * 100) : 0;
  const history = roomPoll.data?.history ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/rooms" className="btn btn-ghost btn-sm">
          <Icon name="chevronLeft" size={14} /> Back to rooms
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <LiveBadge />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => refreshAll()}>
            <Icon name="refresh" size={14} className={roomPoll.loading || queuePoll.loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      <PageHeader
        title={room.name}
        subtitle={room.description || "Room management view"}
        actions={
          <>
            {room.is_active ? <StatusBadge status={room.status} /> : <Badge tone="slate">Inactive</Badge>}
            <Badge tone="blue"><Icon name="users" size={12} /> {room.capacity} seats</Badge>
            <Badge tone="orange">{formatPeso(room.hourly_rate)}/hr</Badge>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditOpen(true)}><Icon name="edit" size={14} /> Edit room</button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Left: session + queue */}
        <div className="space-y-5 xl:col-span-2">
          <section className="panel">
            <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-pink-500/15 text-pink-300"><Icon name="user" size={17} /></span>
                <div>
                  <h2 className="text-[0.95rem] font-bold text-white">{room.session ? "Active session" : "No active session"}</h2>
                  <p className="mt-0.5 text-xs text-[#9a93c4]">One active session per room is enforced by the database</p>
                </div>
              </div>
              {room.session && <Badge tone="green">Session #{room.session.id}</Badge>}
            </header>
            <div className="p-5 pt-4">
              {room.session ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-violet-400/10 bg-black/20 p-4">
                    <p className="label">Customer</p>
                    <p className="text-base font-extrabold text-white">{room.session.customer_name}</p>
                    <p className="mt-0.5 text-xs text-[#9a93c4]">{room.session.guest_count} of {room.capacity} seats occupied</p>
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-[#b6b0dc]"><Icon name="clock" size={13} /> Started {formatTimeOnly(room.session.started_at)} ({relativeTime(room.session.started_at)})</p>
                    <p className="mt-1 text-xs text-[#b6b0dc]">Duration: <b className="text-white">{formatElapsed(room.session.started_at, nowMs)}</b></p>
                    {room.session.planned_end_at && (
                      <p className="mt-1 text-xs text-[#b6b0dc]">Planned end: <b className="text-white">{formatTimeOnly(room.session.planned_end_at)}</b></p>
                    )}
                    {room.session.reservation_id && <p className="mt-2"><Badge tone="blue">From reservation #{room.session.reservation_id}</Badge></p>}
                  </div>
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-orange-400/20 bg-orange-400/[0.05] p-4">
                    <div>
                      <p className="label">Checkout &amp; billing</p>
                      <p className="text-xs leading-relaxed text-[#c9c3e8]">Billing is rounded up to full hours from the session start, at {formatPeso(room.hourly_rate)} per hour. You can change the amount before checkout.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="btn btn-primary" onClick={openCheckout} disabled={rowBusy === "room"}>
                        {rowBusy === "room" ? <Spinner size={14} /> : <Icon name="creditCard" size={15} />} Check out customer
                      </button>
                      <Link href="/admin/now-playing" className="btn btn-ghost btn-sm"><Icon name="music" size={14} /> Live player status</Link>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <EmptyState icon="door" title={`${room.name} is ${room.is_active ? room.status : "inactive"}`} text="Customers are checked in from Reservations (check-in) or by starting a walk-in session in their Room Info page.">
                    <Link href="/admin/reservations" className="btn btn-primary btn-sm"><Icon name="calendar" size={14} /> Reservations</Link>
                  </EmptyState>
                  {room.is_active && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#9a93c4]">Set room status:</span>
                      {(["available", "reserved", "maintenance"] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`btn btn-sm ${room.status === s ? "btn-primary" : "btn-outline"}`}
                          disabled={rowBusy === "room" || room.status === s}
                          onClick={() => patchRoom({ status: s }, `${room.name} set to ${s}.`)}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon name="list" size={17} /></span>
                <div>
                  <h2 className="text-[0.95rem] font-bold text-white">Karaoke queue</h2>
                  <p className="mt-0.5 text-xs text-[#9a93c4]">Current song and waiting requests for this room</p>
                </div>
              </div>
              {room.session && <Badge tone="purple">{pending.length} waiting</Badge>}
            </header>
            <div className="space-y-4 p-5 pt-4">
              {!room.session ? (
                <p className="text-xs text-[#8d86b8]">A queue appears when the room has an active session.</p>
              ) : current ? (
                <div className="rounded-2xl border border-violet-400/12 bg-black/25 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <Artwork song={current.song} size={58} rounded="rounded-xl" glow />
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-pink-300">Now playing</p>
                      <p className="truncate text-base font-extrabold text-white">{current.song.title}</p>
                      <p className="truncate text-xs text-pink-200">{current.song.artist} · requested by {current.requestedByName}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      <StatusBadge status={current.playback.state === "playing" ? "playing" : current.playback.state === "paused" ? "paused" : "stopped"} label={current.playback.state === "playing" ? "Playing" : current.playback.state === "paused" ? "Paused" : "Ready"} />
                      {current.song.audio_status === "unavailable" && <Badge tone="slate">No licensed audio</Badge>}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <ProgressBar value={pct} max={100} tone="pink" className="flex-1" />
                    <span className="text-[11px] font-semibold tabular-nums text-[#b6b0dc]">{formatRelative(current.playback.position, current.song.duration_seconds)}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm({ action: "skip_current", entryId: current.queueId, title: current.song.title })}>
                      <Icon name="next" size={14} /> Skip song
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirm({ action: "remove", entryId: current.queueId, title: current.song.title })}>
                      <Icon name="trash" size={14} /> Remove current
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-violet-400/20 px-4 py-5 text-center text-xs text-[#9a93c4]">No song is playing. The next waiting song starts automatically when the customer adds one.</div>
              )}

              {room.session && pending.length > 0 && (
                <ol className="space-y-2">
                  {pending.map((q, idx) => (
                    <li key={q.queueId} className="flex flex-wrap items-center gap-2.5 rounded-xl border border-violet-400/10 bg-black/20 p-2.5 sm:flex-nowrap">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-[11px] font-extrabold text-violet-200">{q.position}</span>
                      <Artwork song={q.song} size={40} rounded="rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">{q.song.title}</p>
                        <p className="truncate text-[10px] text-[#8d86b8]">{q.song.artist} · {formatClock(q.song.duration_seconds)} · {q.requestedByName}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" className="icon-btn" title="Move up" aria-label="Move up" disabled={idx === 0 || rowBusy !== null} onClick={() => queueAction("move_up", q.queueId, q.song.title)}><Icon name="arrowUp" size={14} /></button>
                        <button type="button" className="icon-btn" title="Move down" aria-label="Move down" disabled={idx === pending.length - 1 || rowBusy !== null} onClick={() => queueAction("move_down", q.queueId, q.song.title)}><Icon name="arrowDown" size={14} /></button>
                        <button type="button" className="icon-btn" title="Move to next" aria-label="Move to next" disabled={idx === 0 || rowBusy !== null} onClick={() => queueAction("move_next", q.queueId, q.song.title)}><Icon name="flag" size={14} /></button>
                        <button type="button" className="icon-btn text-rose-300 hover:bg-rose-500/15" title="Remove from queue" aria-label="Remove from queue" disabled={rowBusy !== null} onClick={() => queueAction("remove", q.queueId, q.song.title, true)}><Icon name="trash" size={14} /></button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {room.session && !current && pending.length === 0 && (
                <p className="text-xs text-[#8d86b8]">Queue is empty.</p>
              )}
            </div>
          </section>
        </div>

        {/* Right: info + history */}
        <div className="space-y-5">
          <section className="panel">
            <header className="px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">Room controls</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">Availability and account status</p>
            </header>
            <div className="space-y-3 p-5 pt-4">
              <div className="panel-soft flex items-center justify-between p-3">
                <span className="text-xs text-[#9a93c4]">Status</span>
                {room.is_active ? <StatusBadge status={room.status} /> : <Badge tone="slate">Inactive</Badge>}
              </div>
              <div className="panel-soft flex items-center justify-between p-3">
                <span className="text-xs text-[#9a93c4]">Capacity</span>
                <span className="text-sm font-bold text-white">{room.capacity} guests</span>
              </div>
              <div className="panel-soft flex items-center justify-between p-3">
                <span className="text-xs text-[#9a93c4]">Hourly rate</span>
                <span className="text-sm font-bold text-orange-300">{formatPeso(room.hourly_rate)}</span>
              </div>
              {room.is_active ? (
                <button type="button" className="btn btn-danger w-full" disabled={Boolean(room.session) || rowBusy === "room"} onClick={() => setDeactivateOpen(true)} title={room.session ? "Check out the active session first" : undefined}>
                  <Icon name="ban" size={14} /> Deactivate room
                </button>
              ) : (
                <button type="button" className="btn btn-success w-full" disabled={rowBusy === "room"} onClick={() => patchRoom({ is_active: true, status: "available" }, `${room.name} reactivated.`)}>
                  <Icon name="power" size={14} /> Reactivate room
                </button>
              )}
              <p className="text-[11px] leading-relaxed text-[#8d86b8]">Deactivated rooms are hidden from customers. Their sessions, payments and reports stay in the database.</p>
            </div>
          </section>

          <section className="panel">
            <header className="px-5 pt-5">
              <h2 className="text-[0.95rem] font-bold text-white">Recent sessions</h2>
              <p className="mt-0.5 text-xs text-[#9a93c4]">Last 10 sessions in this room</p>
            </header>
            <div className="p-5 pt-4">
              {history.length === 0 ? (
                <EmptyState icon="history" title="No sessions yet" text="Session history for this room appears here." />
              ) : (
                <ul className="scrollbar-thin max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {history.map((h) => (
                    <li key={h.id} className="rounded-xl border border-violet-400/10 bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-white">{h.customer_name}</p>
                        <StatusBadge status={h.status === "active" ? "active" : h.status === "completed" ? "completed" : "inactive"} label={h.status === "active" ? "Active" : h.status === "completed" ? "Completed" : h.status} />
                      </div>
                      <p className="mt-1 text-[11px] text-[#9a93c4]">{formatDateTime(h.started_at)}{h.ended_at ? ` – ${formatTimeOnly(h.ended_at)}` : " – ongoing"} · {h.guest_count} guests</p>
                      <p className="mt-0.5 text-[11px] text-[#8d86b8]">
                        {h.payment_amount != null ? `Paid ${formatPeso(h.payment_amount)} (${h.payment_method})` : "No payment recorded"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      <RoomFormModal
        open={editOpen}
        room={room as unknown as RoomFormRoom}
        onClose={() => setEditOpen(false)}
        onSaved={async (message) => {
          setEditOpen(false);
          toast(message, "success");
          await refreshAll();
        }}
      />

      <Modal
        open={Boolean(checkout)}
        onClose={() => { if (rowBusy !== "room") setCheckout(null); }}
        title={`Check out ${room.session?.customer_name ?? "customer"}`}
        subtitle={`${room.name} · ${room.session ? formatElapsed(room.session.started_at) + " session" : ""}`}
        maxWidth="max-w-md"
        footer={
          <>
            <button type="button" className="btn btn-outline" disabled={rowBusy === "room"} onClick={() => setCheckout(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={rowBusy === "room"} onClick={submitCheckout}>
              {rowBusy === "room" && <Spinner size={14} />} Check out &amp; record payment
            </button>
          </>
        }
      >
        {checkout && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[#9a93c4]">Checkout ends the session, stops the queue and records a completed payment. The room becomes available (or reserved if another approved booking is next).</p>
            <Field label="Amount to collect (₱)">
              <input className="input" type="number" min={0} step="0.01" value={checkout.amount} onChange={(e) => setCheckout({ ...checkout, amount: e.target.value })} />
            </Field>
            <Field label="Payment method">
              <select className="input" value={checkout.method} onChange={(e) => setCheckout({ ...checkout, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="gcash">GCash</option>
                <option value="maya">Maya</option>
                <option value="card">Card</option>
              </select>
            </Field>
            <Field label="Note (optional)">
              <input className="input" value={checkout.note} onChange={(e) => setCheckout({ ...checkout, note: e.target.value })} placeholder="e.g. 2h session + snacks" />
            </Field>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.action === "skip_current" ? "Skip the current song?" : "Remove this song?"}
        message={
          confirm ? (
            confirm.action === "skip_current" ? (
              <>Skip <b className="text-white">{confirm.title}</b> and start the next waiting song?</>
            ) : (
              <>Remove <b className="text-white">{confirm.title}</b> from the queue? The customer's queue updates immediately.</>
            )
          ) : null
        }
        confirmLabel={actionBusy ? "Working…" : confirm?.action === "skip_current" ? "Skip song" : "Remove song"}
        busy={actionBusy}
        onConfirm={runConfirm}
        onClose={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={deactivateOpen}
        title="Deactivate this room?"
        message={<><b className="text-white">{room.name}</b> will be hidden from customers and cannot be booked. History is kept.</>}
        confirmLabel={actionBusy ? "Deactivating…" : "Deactivate room"}
        busy={actionBusy}
        onConfirm={doDeactivate}
        onClose={() => setDeactivateOpen(false)}
      />
    </div>
  );
}
