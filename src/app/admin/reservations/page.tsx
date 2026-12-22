"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import type { ReservationAdmin } from "@/lib/admin-types";
import { api, errorMessage, useDebounced, usePoll } from "@/lib/client";
import { formatPeso, formatPrettyDate, formatPrettyTime } from "@/lib/format-extra";

type CustomerOpt = { id: number; name: string; email: string };
type RoomOpt = { id: number; name: string; capacity: number; hourly_rate: number; status: string; is_active: number };

type FormState = {
  id: number | null;
  customer_id: string;
  room_id: string;
  date: string;
  start_time: string;
  end_time: string;
  guests: string;
  notes: string;
  status: string;
};

export default function AdminReservationsPage() {
  const { toast } = useToast();
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q, 300);
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (date) params.set("date", date);
  if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
  const { data, error, loading, refresh } = usePoll<{ reservations: ReservationAdmin[]; customers: CustomerOpt[]; rooms: RoomOpt[]; today: string }>(
    `/api/admin/reservations?${params.toString()}`,
    6000
  );
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "reject" | "cancel"; res: ReservationAdmin }>(null);
  const [money, setMoney] = useState<null | { kind: "checkout" | "mark_paid"; res: ReservationAdmin; amount: string; method: string }>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const today = data?.today ?? "";
  const reservations = data?.reservations ?? [];

  const runAction = async (res: ReservationAdmin, action: string, extra: Record<string, unknown> = {}, successMessage?: string) => {
    setBusyId(res.id);
    try {
      const out = await api<{ message?: string }>(`/api/admin/reservations/${res.id}`, { method: "PATCH", body: { action, ...extra } });
      toast(out.message ?? successMessage ?? "Reservation updated.", "success");
      setConfirm(null);
      setMoney(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const openCreate = () => {
    setFormError(null);
    const tomorrow = today ? new Date(new Date(today + "T00:00:00Z").getTime() + 86400000).toISOString().slice(0, 10) : "";
    setForm({ id: null, customer_id: "", room_id: "", date: tomorrow, start_time: "19:00", end_time: "21:00", guests: "4", notes: "", status: "pending" });
  };

  const openEdit = (r: ReservationAdmin) => {
    setFormError(null);
    setForm({ id: r.id, customer_id: String(r.customer_id), room_id: String(r.room_id), date: r.date, start_time: r.start_time, end_time: r.end_time, guests: String(r.guests), notes: r.notes ?? "", status: r.status });
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError(null);
    if (!form.id && !form.customer_id) return setFormError("Please choose a customer.");
    if (!form.room_id) return setFormError("Please choose a room.");
    if (!form.date) return setFormError("Please choose a date.");
    if (!form.start_time || !form.end_time) return setFormError("Please set start and end times.");
    if (form.end_time <= form.start_time) return setFormError("End time must be after start time.");
    setFormBusy(true);
    try {
      const payload: Record<string, unknown> = {
        room_id: Number(form.room_id),
        date: form.date,
        start_time: form.start_time,
        end_time: form.end_time,
        guests: Number(form.guests),
        notes: form.notes,
      };
      let out: { message?: string };
      if (form.id) {
        out = await api(`/api/admin/reservations/${form.id}`, { method: "PATCH", body: payload });
      } else {
        out = await api("/api/admin/reservations", { method: "POST", body: { ...payload, customer_id: Number(form.customer_id), status: form.status } });
      }
      toast(out.message ?? "Reservation saved.", "success");
      setForm(null);
      await refresh();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setFormBusy(false);
    }
  };

  const defaultAmount = (r: ReservationAdmin) => {
    const startMin = Number(r.start_time.slice(0, 2)) * 60 + Number(r.start_time.slice(3));
    const endMin = Number(r.end_time.slice(0, 2)) * 60 + Number(r.end_time.slice(3));
    const hours = Math.max(1, (endMin - startMin) / 60);
    return String(Math.round(hours * r.room_rate));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reservations"
        subtitle="Approve requests, check guests in, record payments and complete checkouts."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
              <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate} disabled={!data}>
              <Icon name="plus" size={14} /> New Reservation
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className="relative">
          <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8d86b8]" />
          <input className="input input-sm w-52 pl-9 sm:w-64" placeholder="Customer, room or date" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search reservations" />
        </div>
        <select className="input input-sm w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="all">All statuses</option>
          {["pending", "approved", "checked_in", "completed", "cancelled", "rejected"].map((s) => (
            <option key={s} value={s}>{s.replace("_", " ")}</option>
          ))}
        </select>
        <input type="date" className="input input-sm w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Filter by date" />
        {(status !== "all" || date || q) && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setStatus("all"); setDate(""); setQ(""); }}>
            Clear filters
          </button>
        )}
        <span className="ml-auto text-xs text-[#8d86b8]">{reservations.length} reservation{reservations.length === 1 ? "" : "s"}</span>
      </div>

      <section className="panel overflow-hidden">
        {error && !data ? (
          <div className="p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
        ) : loading && !data ? (
          <LoadingBlock label="Loading reservations…" />
        ) : reservations.length === 0 ? (
          <div className="p-5">
            <EmptyState icon="calendar" title="No reservations found" text="Create a reservation for a customer, or clear the filters.">
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Icon name="plus" size={14} /> New Reservation</button>
            </EmptyState>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Room</th>
                  <th>Schedule</th>
                  <th>Guests</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((r) => {
                  const isToday = r.date === today;
                  const working = busyId === r.id;
                  return (
                    <tr key={r.id}>
                      <td>
                        <p className="font-semibold text-white">{r.customer_name}</p>
                        <p className="text-[11px] text-[#8d86b8]">{r.customer_email}</p>
                        {r.notes && <p className="mt-0.5 max-w-[200px] truncate text-[11px] italic text-[#9a93c4]" title={r.notes}>“{r.notes}”</p>}
                      </td>
                      <td>
                        <p className="font-semibold text-white">{r.room_name}</p>
                        <p className="text-[11px] text-[#8d86b8]">{formatPeso(r.room_rate)}/hr</p>
                      </td>
                      <td className="whitespace-nowrap">
                        <p className="text-xs font-semibold text-white">{formatPrettyDate(r.date)} {isToday && <Badge tone="pink" className="ml-1">Today</Badge>}</p>
                        <p className="text-[11px] text-[#9a93c4]">{formatPrettyTime(r.start_time)} – {formatPrettyTime(r.end_time)}</p>
                      </td>
                      <td className="text-center text-sm font-bold">{r.guests}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td>
                        <StatusBadge status={r.payment_status} />
                        {r.paid_amount > 0 && <p className="mt-1 text-[11px] font-semibold text-orange-300">{formatPeso(r.paid_amount)}</p>}
                      </td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {r.status === "pending" && (
                            <>
                              <button type="button" className="btn btn-success btn-sm" disabled={working} onClick={() => runAction(r, "approve")}>
                                {working ? <Spinner size={13} /> : <Icon name="check" size={13} />} Approve
                              </button>
                              <button type="button" className="btn btn-danger btn-sm" disabled={working} onClick={() => setConfirm({ kind: "reject", res: r })}>Reject</button>
                            </>
                          )}
                          {r.status === "approved" && (
                            <>
                              {isToday && (
                                <button type="button" className="btn btn-primary btn-sm" disabled={working} onClick={() => runAction(r, "check_in")}>
                                  {working ? <Spinner size={13} /> : <Icon name="userPlus" size={13} />} Check in
                                </button>
                              )}
                              {r.payment_status === "unpaid" && (
                                <button type="button" className="btn btn-success btn-sm" onClick={() => setMoney({ kind: "mark_paid", res: r, amount: defaultAmount(r), method: "cash" })}>
                                  <Icon name="creditCard" size={13} /> Record payment
                                </button>
                              )}
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}><Icon name="edit" size={13} /> Edit</button>
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirm({ kind: "cancel", res: r })}>Cancel</button>
                            </>
                          )}
                          {r.status === "pending" && (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}><Icon name="edit" size={13} /> Edit</button>
                          )}
                          {r.status === "checked_in" && (
                            <>
                              {r.active_session_id && (
                                <button type="button" className="btn btn-primary btn-sm" disabled={working} onClick={() => setMoney({ kind: "checkout", res: r, amount: defaultAmount(r), method: "cash" })}>
                                  {working ? <Spinner size={13} /> : <Icon name="creditCard" size={13} />} Check out
                                </button>
                              )}
                              {!r.active_session_id && r.payment_status === "unpaid" && (
                                <button type="button" className="btn btn-success btn-sm" onClick={() => setMoney({ kind: "mark_paid", res: r, amount: defaultAmount(r), method: "cash" })}>
                                  <Icon name="creditCard" size={13} /> Record payment
                                </button>
                              )}
                            </>
                          )}
                          {r.status === "completed" && r.payment_status === "unpaid" && (
                            <button type="button" className="btn btn-success btn-sm" onClick={() => setMoney({ kind: "mark_paid", res: r, amount: defaultAmount(r), method: "cash" })}>
                              <Icon name="creditCard" size={13} /> Record payment
                            </button>
                          )}
                          {["completed", "cancelled", "rejected"].includes(r.status) && <span className="text-[11px] text-[#8d86b8]">No actions</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create / edit modal */}
      <Modal
        open={Boolean(form)}
        onClose={() => { if (!formBusy) setForm(null); }}
        title={form?.id ? `Edit reservation #${form.id}` : "New reservation"}
        subtitle="Room conflicts and capacity are checked on the server before saving."
        maxWidth="max-w-xl"
        footer={
          <>
            <button type="button" className="btn btn-outline" disabled={formBusy} onClick={() => setForm(null)}>Cancel</button>
            <button type="submit" form="reservation-form" className="btn btn-primary" disabled={formBusy}>
              {formBusy && <Spinner size={14} />}
              {form?.id ? "Save changes" : "Create reservation"}
            </button>
          </>
        }
      >
        {form && (
          <form id="reservation-form" onSubmit={submitForm} className="space-y-4" noValidate>
            {formError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-rose-300" /> <span>{formError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Customer">
                {form.id ? (
                  <input className="input" value={data?.reservations.find((r) => r.id === form.id)?.customer_name ?? ""} disabled />
                ) : (
                  <select className="input" value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} required>
                    <option value="">Choose a customer…</option>
                    {data?.customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
                  </select>
                )}
              </Field>
              <Field label="Room">
                <select className="input" value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value })} required>
                  <option value="">Choose a room…</option>
                  {data?.rooms.filter((rm) => rm.is_active).map((rm) => (
                    <option key={rm.id} value={rm.id}>{rm.name} · {rm.capacity} seats · {formatPeso(rm.hourly_rate)}/hr{rm.status === "maintenance" ? " (maintenance)" : ""}</option>
                  ))}
                </select>
              </Field>
              <Field label="Date">
                <input className="input" type="date" value={form.date} min={today} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
              </Field>
              <Field label="Guests">
                <input className="input" type="number" min={1} max={50} value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} required />
              </Field>
              <Field label="Start time">
                <input className="input" type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} required />
              </Field>
              <Field label="End time">
                <input className="input" type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} required />
              </Field>
              {!form.id && (
                <Field label="Initial status" className="sm:col-span-2">
                  <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    <option value="pending">Pending approval</option>
                    <option value="approved">Approved</option>
                  </select>
                </Field>
              )}
              <Field label="Notes (optional)" className="sm:col-span-2">
                <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Occasion, requests, etc." />
              </Field>
            </div>
          </form>
        )}
      </Modal>

      {/* Money modal */}
      <Modal
        open={Boolean(money)}
        onClose={() => { if (!busy) setMoney(null); }}
        title={money?.kind === "checkout" ? "Check out and record payment" : "Record payment"}
        subtitle={money ? `${money.res.customer_name} · ${money.res.room_name} · ${formatPrettyDate(money.res.date)}` : undefined}
        maxWidth="max-w-md"
        footer={
          <>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setMoney(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => {
                if (!money) return;
                const amount = Number(money.amount);
                if (!Number.isFinite(amount) || amount < 0) {
                  toast("Enter a valid amount.", "error");
                  return;
                }
                if (money.kind === "checkout") runAction(money.res, "checkout", { amount, method: money.method });
                else runAction(money.res, "mark_paid", { amount, method: money.method });
              }}
            >
              {busy && <Spinner size={14} />}
              {money?.kind === "checkout" ? "Check out & record payment" : "Record payment"}
            </button>
          </>
        }
      >
        {money && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[#9a93c4]">
              {money.kind === "checkout"
                ? "Checkout ends the active session, frees the room (or marks it reserved if another approved booking is next) and saves a completed payment that counts in revenue."
                : "This saves a completed payment linked to the reservation and marks it as paid."}
            </p>
            <Field label="Amount (₱)">
              <input className="input" type="number" min={0} step="0.01" value={money.amount} onChange={(e) => setMoney({ ...money, amount: e.target.value })} />
            </Field>
            <Field label="Payment method">
              <select className="input" value={money.method} onChange={(e) => setMoney({ ...money, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="gcash">GCash</option>
                <option value="maya">Maya</option>
                <option value="card">Card</option>
              </select>
            </Field>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.kind === "reject" ? "Reject this reservation?" : "Cancel this reservation?"}
        message={
          confirm ? (
            <>
              {confirm.kind === "reject" ? "Reject" : "Cancel"} the reservation for <b className="text-white">{confirm.res.customer_name}</b> · {confirm.res.room_name} · {formatPrettyDate(confirm.res.date)} {formatPrettyTime(confirm.res.start_time)}? The customer sees the new status in their dashboard.
            </>
          ) : null
        }
        confirmLabel={confirm?.kind === "reject" ? "Reject" : "Cancel reservation"}
        cancelLabel="Keep it"
        busy={busyId !== null}
        onConfirm={() => {
          if (!confirm) return;
          runAction(confirm.res, confirm.kind === "reject" ? "reject" : "cancel");
        }}
        onClose={() => setConfirm(null)}
      />
      <span className="hidden">{busy ? "" : ""}</span>
    </div>
  );
}
