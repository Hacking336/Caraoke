"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, LoadingBlock, PageHeader, StatusBadge } from "@/components/ui";
import { api, errorMessage, useDebounced, usePoll } from "@/lib/client";
import { formatDateTime, formatPeso } from "@/lib/format-extra";

type CustomerRow = {
  id: number;
  name: string;
  email: string;
  status: string;
  created_at: string;
  phone: string | null;
  tier: string | null;
  sessions: number;
  spent: number;
  last_visit: string | null;
  favorites: number;
  reservations: number;
  active_room: string | null;
};

export default function AdminCustomersPage() {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const debouncedQ = useDebounced(q, 300);
  const params = new URLSearchParams();
  if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
  if (status !== "all") params.set("status", status);
  const { data, error, loading, refresh } = usePoll<{ customers: CustomerRow[] }>(`/api/admin/customers?${params.toString()}`, 6000);
  const [confirm, setConfirm] = useState<CustomerRow | null>(null);
  const [busy, setBusy] = useState(false);
  const customers = data?.customers ?? [];

  const toggleStatus = async () => {
    if (!confirm) return;
    const next = confirm.status === "active" ? "inactive" : "active";
    setBusy(true);
    try {
      const res = await api<{ message?: string }>(`/api/admin/customers/${confirm.id}`, { method: "PATCH", body: { status: next } });
      toast(res.message ?? "Customer updated.", "success");
      setConfirm(null);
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
        title="Customers"
        subtitle="Customer records, visit history and account status. Inactive customers cannot sign in."
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
            <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8d86b8]" />
          <input className="input input-sm w-56 pl-9 sm:w-72" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
        </div>
        <select className="input input-sm w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by account status">
          <option value="all">All accounts</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <span className="ml-auto text-xs text-[#8d86b8]">{customers.length} customer{customers.length === 1 ? "" : "s"}</span>
      </div>

      <section className="panel overflow-hidden">
        {error && !data ? (
          <div className="p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
        ) : loading && !data ? (
          <LoadingBlock label="Loading customers…" />
        ) : customers.length === 0 ? (
          <div className="p-5"><EmptyState icon="users" title="No customers found" text="Try another search or clear the status filter." /></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Tier</th>
                  <th>Sessions</th>
                  <th>Total spent</th>
                  <th>Last visit</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/70 to-pink-500/70 text-[11px] font-bold text-white">
                          {c.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">{c.name} {c.active_room && <Badge tone="pink" className="ml-1">{c.active_room}</Badge>}</p>
                          <p className="truncate text-[11px] text-[#8d86b8]">{c.email}{c.phone ? ` · ${c.phone}` : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td><StatusBadge status={c.tier ?? "Regular"} /></td>
                    <td className="text-sm font-bold">{c.sessions}</td>
                    <td className="whitespace-nowrap text-sm font-bold text-orange-300">{formatPeso(c.spent)}</td>
                    <td className="whitespace-nowrap text-xs text-[#9a93c4]">{c.last_visit ? formatDateTime(c.last_visit) : "Never"}</td>
                    <td><StatusBadge status={c.status} /></td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        <Link href={`/admin/customers/${c.id}`} className="btn btn-ghost btn-sm"><Icon name="eye" size={13} /> Profile</Link>
                        <button type="button" className={`btn btn-sm ${c.status === "active" ? "btn-danger" : "btn-success"}`} onClick={() => setConfirm(c)}>
                          <Icon name={c.status === "active" ? "ban" : "check"} size={13} /> {c.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.status === "active" ? "Deactivate this customer account?" : "Activate this customer account?"}
        message={
          confirm?.status === "active" ? (
            <><b className="text-white">{confirm.name}</b> will be signed out and cannot sign in again until reactivated. Their history stays saved.</>
          ) : (
            <><b className="text-white">{confirm?.name}</b> will be able to sign in and book rooms again.</>
          )
        }
        confirmLabel={busy ? "Saving…" : confirm?.status === "active" ? "Deactivate account" : "Activate account"}
        tone={confirm?.status === "active" ? "danger" : "primary"}
        busy={busy}
        onConfirm={toggleStatus}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
