"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { RoomFormModal, type RoomFormRoom } from "@/components/RoomFormModal";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, LiveBadge, LoadingBlock, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import type { AdminRoom } from "@/lib/admin-types";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatElapsed, formatPeso, formatRelative } from "@/lib/format-extra";

export default function AdminRoomsPage() {
  const { toast } = useToast();
  const { data, error, loading, refresh } = usePoll<{ rooms: AdminRoom[]; defaults: { default_hourly_rate: number; max_room_capacity: number } }>("/api/admin/rooms", 5000);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminRoom | null>(null);
  const [confirmRoom, setConfirmRoom] = useState<AdminRoom | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  const rooms = data?.rooms ?? [];

  const patchRoom = async (room: AdminRoom, body: Record<string, unknown>, okMessage: string) => {
    setRowBusy(room.id);
    try {
      const res = await api<{ message?: string }>(`/api/admin/rooms/${room.id}`, { method: "PATCH", body });
      toast(res.message ?? okMessage, "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const deactivate = async () => {
    if (!confirmRoom) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/admin/rooms/${confirmRoom.id}`, { method: "DELETE" });
      toast(res.message ?? "Room updated.", "success");
      setConfirmRoom(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const nowMs = Date.now();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Rooms"
        subtitle="Create, edit, deactivate and monitor all karaoke rooms. Status changes reach customer dashboards automatically."
        actions={
          <>
            <LiveBadge />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
              <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Icon name="plus" size={14} /> Add Room
            </button>
          </>
        }
      />

      {error && !data ? (
        <div className="panel p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
      ) : loading && !data ? (
        <div className="panel"><LoadingBlock label="Loading rooms…" /></div>
      ) : rooms.length === 0 ? (
        <div className="panel p-5">
          <EmptyState icon="rooms" title="No rooms yet" text="Add your first karaoke room to start taking sessions.">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setEditing(null); setFormOpen(true); }}><Icon name="plus" size={14} /> Add Room</button>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => {
            const working = rowBusy === room.id;
            const pct = room.current && room.current.duration_seconds > 0 ? Math.min(100, (room.current.position / room.current.duration_seconds) * 100) : 0;
            return (
              <article key={room.id} className={`panel overflow-hidden transition ${room.is_active ? "" : "opacity-70"}`}>
                <div className="viewer-bg p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-extrabold text-white">{room.name}</h2>
                        {room.is_active ? <StatusBadge status={room.status} /> : <Badge tone="slate">Inactive</Badge>}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#9a93c4]">{room.description || "No description"}</p>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                      <Icon name="door" size={18} />
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                    <span className="badge badge-blue"><Icon name="users" size={12} /> {room.capacity} seats</span>
                    <span className="badge badge-orange">{formatPeso(room.hourly_rate)}/hr</span>
                    {room.session && <Badge tone="purple">{room.queueCount} in queue</Badge>}
                  </div>

                  {room.session ? (
                    <div className="mt-3 rounded-xl border border-violet-400/12 bg-black/25 p-3">
                      <p className="text-xs font-bold text-white">{room.session.customer_name}</p>
                      <p className="text-[11px] text-[#9a93c4]">
                        {room.session.guest_count} / {room.capacity} guests · {formatElapsed(room.session.started_at, nowMs)} in session
                      </p>
                      {room.current ? (
                        <>
                          <p className="mt-1.5 truncate text-xs font-semibold text-pink-200">{room.current.title} <span className="font-normal text-[#9a93c4]">· {room.current.artist}</span></p>
                          <div className="mt-1 flex items-center gap-2">
                            <ProgressBar value={pct} max={100} tone="pink" className="flex-1" />
                            <span className="text-[10px] font-semibold tabular-nums text-[#b6b0dc]">{formatRelative(room.current.position, room.current.duration_seconds)}</span>
                          </div>
                        </>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-[#8d86b8]">No song playing</p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 rounded-xl border border-dashed border-violet-400/15 px-3 py-3 text-center text-[11px] text-[#8d86b8]">
                      {!room.is_active ? "Room is deactivated" : room.status === "maintenance" ? "Room is under maintenance" : room.status === "reserved" ? "Reserved for an upcoming guest" : "Available — no active session"}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Link href={`/admin/rooms/${room.id}`} className="btn btn-primary btn-sm">
                      <Icon name="monitor" size={13} /> Open room
                    </Link>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditing(room); setFormOpen(true); }}>
                      <Icon name="edit" size={13} /> Edit
                    </button>
                    {room.is_active && !room.session && (
                      <select
                        className="input input-sm w-auto"
                        value={room.status === "occupied" ? "" : room.status}
                        disabled={working}
                        onChange={(e) => patchRoom(room, { status: e.target.value }, `Status set to ${e.target.value}.`)}
                        aria-label={`Set status for ${room.name}`}
                      >
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="maintenance">Maintenance</option>
                      </select>
                    )}
                    {room.is_active ? (
                      <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(room.session)} title={room.session ? "Check out the active session first" : "Deactivate room"} onClick={() => setConfirmRoom(room)}>
                        <Icon name="ban" size={13} /> Deactivate
                      </button>
                    ) : (
                      <button type="button" className="btn btn-success btn-sm" disabled={working} onClick={() => patchRoom(room, { is_active: true, status: "available" }, `${room.name} reactivated.`)}>
                        <Icon name="power" size={13} /> Reactivate
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <RoomFormModal
        open={formOpen}
        room={editing as RoomFormRoom | null}
        defaultRate={data?.defaults.default_hourly_rate ?? 600}
        maxCapacity={data?.defaults.max_room_capacity ?? 14}
        onClose={() => setFormOpen(false)}
        onSaved={async (message) => {
          setFormOpen(false);
          toast(message, "success");
          await refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmRoom)}
        title="Deactivate this room?"
        message={
          <>
            <b className="text-white">{confirmRoom?.name}</b> will be hidden from customers and cannot be booked. Historical sessions, payments and reports are kept. You can reactivate it anytime.
          </>
        }
        confirmLabel={busy ? "Deactivating…" : "Deactivate room"}
        busy={busy}
        onConfirm={deactivate}
        onClose={() => setConfirmRoom(null)}
      />
    </div>
  );
}
