"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Field, Modal, Spinner } from "./ui";
import { api, errorMessage } from "@/lib/client";
import { formatPeso } from "@/lib/time";

export type RoomFormRoom = {
  id: number;
  name: string;
  capacity: number;
  hourly_rate: number;
  status: string;
  is_active: number;
  description: string | null;
  session?: unknown | null;
};

export function RoomFormModal({
  open,
  room,
  defaultRate = 600,
  maxCapacity = 14,
  onClose,
  onSaved,
}: {
  open: boolean;
  room: RoomFormRoom | null;
  defaultRate?: number;
  maxCapacity?: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const editing = Boolean(room);
  const [form, setForm] = useState({ name: "", capacity: "8", hourly_rate: String(defaultRate), description: "", status: "available" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (room) {
      setForm({
        name: room.name,
        capacity: String(room.capacity),
        hourly_rate: String(room.hourly_rate),
        description: room.description ?? "",
        status: room.status,
      });
    } else {
      setForm({ name: "", capacity: "8", hourly_rate: String(defaultRate), description: "", status: "available" });
    }
  }, [open, room, defaultRate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) return setError("Room name is required.");
    const capacity = Number(form.capacity);
    const rate = Number(form.hourly_rate);
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 50) return setError("Capacity must be between 1 and 50.");
    if (!Number.isFinite(rate) || rate <= 0) return setError("Hourly rate must be greater than zero.");
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        capacity,
        hourly_rate: rate,
        description: form.description.trim(),
      };
      let res: { message?: string };
      if (room) {
        const hasSession = Boolean(room.session);
        if (!hasSession) payload.status = form.status;
        res = await api(`/api/admin/rooms/${room.id}`, { method: "PATCH", body: payload });
      } else {
        res = await api("/api/admin/rooms", { method: "POST", body: payload });
      }
      onSaved(res.message ?? (room ? "Room updated." : "Room created."));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const occupied = Boolean(room?.session);

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      title={editing ? `Edit ${room?.name ?? "room"}` : "Add a karaoke room"}
      subtitle="Room name, capacity, hourly rate and availability."
      maxWidth="max-w-lg"
      footer={
        <>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" form="room-form" className="btn btn-primary" disabled={busy}>
            {busy && <Spinner size={14} />}
            {editing ? "Save room" : "Create room"}
          </button>
        </>
      }
    >
      <form id="room-form" onSubmit={submit} className="space-y-4" noValidate>
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
            <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-rose-300" /> <span>{error}</span>
          </div>
        )}
        <Field label="Room name">
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Room 301" required />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={`Capacity (max ${maxCapacity})`}>
            <input className="input" type="number" min={1} max={50} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required />
          </Field>
          <Field label="Hourly rate (₱)" hint={`Preview: ${formatPeso(Number(form.hourly_rate) || 0)} per hour`}>
            <input className="input" type="number" min={1} step="1" value={form.hourly_rate} onChange={(e) => setForm({ ...form, hourly_rate: e.target.value })} required />
          </Field>
        </div>
        <Field label="Description (optional)">
          <textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Room features, screen size, etc." />
        </Field>
        {editing && (
          <Field label="Room status" hint={occupied ? "This room has an active session. Check out the customer before changing its status." : "Occupied is set automatically when a customer checks in."}>
            <select className="input" value={form.status} disabled={occupied} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="available">Available</option>
              <option value="reserved">Reserved</option>
              <option value="maintenance">Maintenance</option>
              {occupied && <option value="occupied">Occupied</option>}
            </select>
          </Field>
        )}
      </form>
    </Modal>
  );
}
