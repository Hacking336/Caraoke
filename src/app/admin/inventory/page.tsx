"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, Field, LoadingBlock, Modal, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatDateTime } from "@/lib/format-extra";

type InvItem = {
  id: number;
  name: string;
  category: string;
  total_qty: number;
  available_qty: number;
  damaged_qty: number;
  status: string;
  last_maintenance_at: string | null;
  notes: string | null;
  updated_at: string;
};

type FormState = { id: number | null; name: string; category: string; total_qty: string; available_qty: string; damaged_qty: string; status: string; notes: string };

export default function AdminInventoryPage() {
  const { toast } = useToast();
  const { data, error, loading, refresh } = usePoll<{ items: InvItem[] }>("/api/admin/inventory", 8000);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<InvItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  const items = data?.items ?? [];
  const totals = items.reduce(
    (acc, it) => {
      acc.total += it.total_qty;
      acc.available += it.available_qty;
      acc.damaged += it.damaged_qty;
      acc.maintenance += Math.max(0, it.total_qty - it.available_qty - it.damaged_qty);
      return acc;
    },
    { total: 0, available: 0, damaged: 0, maintenance: 0 }
  );

  const openForm = (item?: InvItem) => {
    setFormError(null);
    if (item) {
      setForm({ id: item.id, name: item.name, category: item.category, total_qty: String(item.total_qty), available_qty: String(item.available_qty), damaged_qty: String(item.damaged_qty), status: item.status, notes: item.notes ?? "" });
    } else {
      setForm({ id: null, name: "", category: "Microphone", total_qty: "0", available_qty: "0", damaged_qty: "0", status: "active", notes: "" });
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError(null);
    const total = Number(form.total_qty);
    const available = Number(form.available_qty);
    const damaged = Number(form.damaged_qty);
    if (!form.name.trim()) return setFormError("Item name is required.");
    if (!form.category.trim()) return setFormError("Category is required.");
    if ([total, available, damaged].some((n) => !Number.isFinite(n) || n < 0)) return setFormError("Quantities must be zero or more.");
    if (available + damaged > total) return setFormError("Available + damaged cannot be more than the total quantity.");
    setFormBusy(true);
    try {
      const payload = { name: form.name.trim(), category: form.category.trim(), total_qty: total, available_qty: available, damaged_qty: damaged, status: form.status, notes: form.notes.trim() };
      const res = form.id
        ? await api<{ message?: string }>(`/api/admin/inventory/${form.id}`, { method: "PATCH", body: payload })
        : await api<{ message?: string }>("/api/admin/inventory", { method: "POST", body: payload });
      toast(res.message ?? "Inventory saved.", "success");
      setForm(null);
      await refresh();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setFormBusy(false);
    }
  };

  const rowAction = async (item: InvItem, body: Record<string, unknown>, okMessage: string) => {
    setRowBusy(item.id);
    try {
      const res = await api<{ message?: string }>(`/api/admin/inventory/${item.id}`, { method: "PATCH", body });
      toast(res.message ?? okMessage, "success");
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRowBusy(null);
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/admin/inventory/${confirmDelete.id}`, { method: "DELETE" });
      toast(res.message ?? "Item removed.", "success");
      setConfirmDelete(null);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory"
        subtitle="Microphones, mixers, speakers and karaoke equipment. Track available, damaged and in-maintenance units."
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openForm()}><Icon name="plus" size={14} /> Add Item</button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total Units", value: totals.total, icon: "box", color: "text-violet-300 bg-violet-500/15" },
          { label: "Available", value: totals.available, icon: "check", color: "text-emerald-300 bg-emerald-400/15" },
          { label: "Damaged", value: totals.damaged, icon: "alert", color: "text-rose-300 bg-rose-500/15" },
          { label: "In Maintenance", value: totals.maintenance, icon: "settings", color: "text-orange-300 bg-orange-400/15" },
        ].map((s) => (
          <div key={s.label} className="panel flex items-center justify-between gap-3 p-4">
            <div><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">{s.label}</p><p className="mt-1 text-2xl font-extrabold text-white">{s.value}</p></div>
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${s.color}`}><Icon name={s.icon} size={19} /></span>
          </div>
        ))}
      </div>

      <section className="panel overflow-hidden">
        {error && !data ? (
          <div className="p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
        ) : loading && !data ? (
          <LoadingBlock label="Loading inventory…" />
        ) : items.length === 0 ? (
          <div className="p-5"><EmptyState icon="box" title="No inventory items" text="Add microphones, mixers and other equipment to start tracking."><button type="button" className="btn btn-primary btn-sm" onClick={() => openForm()}><Icon name="plus" size={14} /> Add Item</button></EmptyState></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>Item</th><th>Category</th><th className="text-center">Total</th><th className="text-center">Available</th><th className="text-center">Damaged</th><th className="text-center">In maintenance</th><th>Status</th><th>Last maintenance</th><th className="text-right">Actions</th></tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const maintenance = Math.max(0, it.total_qty - it.available_qty - it.damaged_qty);
                  return (
                    <tr key={it.id}>
                      <td>
                        <p className="font-semibold text-white">{it.name}</p>
                        {it.notes && <p className="max-w-[220px] truncate text-[11px] text-[#8d86b8]" title={it.notes}>{it.notes}</p>}
                      </td>
                      <td><Badge tone="purple">{it.category}</Badge></td>
                      <td className="text-center font-bold">{it.total_qty}</td>
                      <td className="text-center font-bold text-emerald-300">{it.available_qty}</td>
                      <td className="text-center font-bold text-rose-300">{it.damaged_qty}</td>
                      <td className="text-center font-bold text-orange-300">{maintenance}</td>
                      <td><StatusBadge status={it.status} /></td>
                      <td className="whitespace-nowrap text-xs text-[#9a93c4]">{it.last_maintenance_at ? formatDateTime(it.last_maintenance_at) : "—"}</td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {it.status === "maintenance" ? (
                            <button type="button" className="btn btn-success btn-sm" disabled={rowBusy === it.id} onClick={() => rowAction(it, { action: "maintenance_done" }, "Back in service.")}>Done</button>
                          ) : (
                            <button type="button" className="btn btn-outline btn-sm" disabled={rowBusy === it.id || it.status === "retired"} onClick={() => rowAction(it, { action: "maintenance_start" }, "Marked for maintenance.")}>Maintenance</button>
                          )}
                          <button type="button" className="icon-btn" title="Edit item" aria-label={`Edit ${it.name}`} onClick={() => openForm(it)}><Icon name="edit" size={14} /></button>
                          <button type="button" className="icon-btn text-rose-300 hover:bg-rose-500/15" title="Delete item" aria-label={`Delete ${it.name}`} onClick={() => setConfirmDelete(it)}><Icon name="trash" size={14} /></button>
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

      <Modal
        open={Boolean(form)}
        onClose={() => { if (!formBusy) setForm(null); }}
        title={form?.id ? "Edit inventory item" : "Add inventory item"}
        subtitle="Available + damaged cannot be more than the total. The rest counts as in maintenance."
        maxWidth="max-w-lg"
        footer={
          <>
            <button type="button" className="btn btn-outline" disabled={formBusy} onClick={() => setForm(null)}>Cancel</button>
            <button type="submit" form="inventory-form" className="btn btn-primary" disabled={formBusy}>{formBusy && <Spinner size={14} />}{form?.id ? "Save item" : "Add item"}</button>
          </>
        }
      >
        {form && (
          <form id="inventory-form" onSubmit={submit} className="space-y-4" noValidate>
            {formError && <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100" role="alert"><Icon name="alert" size={16} className="mt-0.5 shrink-0 text-rose-300" /><span>{formError}</span></div>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Item name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Wireless Microphone" required /></Field>
              <Field label="Category"><input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} list="inv-categories" required />
                <datalist id="inv-categories">{["Microphone", "Mixer", "Speaker", "Kiosk", "Cable", "Lighting", "Hygiene", "Accessory"].map((c) => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label="Total quantity"><input className="input" type="number" min={0} value={form.total_qty} onChange={(e) => setForm({ ...form, total_qty: e.target.value })} required /></Field>
              <Field label="Available quantity"><input className="input" type="number" min={0} value={form.available_qty} onChange={(e) => setForm({ ...form, available_qty: e.target.value })} required /></Field>
              <Field label="Damaged quantity"><input className="input" type="number" min={0} value={form.damaged_qty} onChange={(e) => setForm({ ...form, damaged_qty: e.target.value })} required /></Field>
              <Field label="Status">
                <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="active">Active</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="retired">Retired</option>
                </select>
              </Field>
              <Field label="Notes (optional)" className="sm:col-span-2"><textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Condition, storage location, repair notes" /></Field>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete this inventory item?"
        message={<><b className="text-white">{confirmDelete?.name}</b> will be removed from inventory tracking. This cannot be undone.</>}
        confirmLabel={busy ? "Deleting…" : "Delete item"}
        busy={busy}
        onConfirm={doDelete}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  );
}
