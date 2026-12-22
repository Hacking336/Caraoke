"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBlock, LoadingBlock, StatCard, StatusBadge } from "@/components/ui";
import { api, errorMessage, usePoll } from "@/lib/client";
import { formatClock, formatDateTime, formatDateOnly, formatPeso, formatPrettyDate, formatPrettyTime, formatTimeOnly } from "@/lib/format-extra";

type Detail = {
  customer: { id: number; name: string; email: string; status: string; created_at: string; phone: string | null; tier: string | null; notes: string | null; joined_at: string | null };
  stats: { plays: number; spent: number; favorites: number; queue: number };
  plays: { id: number; title: string; artist: string; played_at: string }[];
  payments: { id: number; amount: number; method: string; status: string; paid_at: string }[];
  favorites: { id: number; title: string; artist: string }[];
};

export default function AdminCustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { toast } = useToast();
  const { data, error, loading, refresh } = usePoll<Detail>(`/api/admin/customers/${id}`, 8000);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const next = data.customer.status === "active" ? "inactive" : "active";
      const res = await api<{ message?: string }>(`/api/admin/customers/${data.customer.id}`, { method: "PATCH", body: { status: next } });
      toast(res.message ?? "Customer updated.", "success");
      setConfirm(false);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) {
    return (
      <div className="space-y-4">
        <Link href="/admin/customers" className="btn btn-ghost btn-sm"><Icon name="chevronLeft" size={14} /> Back to customers</Link>
        <div className="panel p-5"><ErrorBlock message={error} onRetry={() => refresh()} /></div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <Link href="/admin/customers" className="btn btn-ghost btn-sm"><Icon name="chevronLeft" size={14} /> Back to customers</Link>
        <div className="panel"><LoadingBlock label="Loading customer profile…" /></div>
      </div>
    );
  }

  const { customer, stats, plays, payments, favorites } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/customers" className="btn btn-ghost btn-sm"><Icon name="chevronLeft" size={14} /> Back to customers</Link>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}><Icon name="refresh" size={14} /> Refresh</button>
      </div>

      <section className="panel viewer-bg flex flex-wrap items-center gap-4 p-5">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-pink-500 text-xl font-black text-white">
          {customer.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-white">{customer.name}</h1>
            <StatusBadge status={customer.status} />
            <StatusBadge status={customer.tier ?? "Regular"} />
          </div>
          <p className="mt-1 text-sm text-[#b6b0dc]">{customer.email}{customer.phone ? ` · ${customer.phone}` : ""}</p>
          <p className="mt-0.5 text-xs text-[#8d86b8]">Customer since {formatDateOnly(customer.created_at)}{customer.notes ? ` · Note: ${customer.notes}` : ""}</p>
        </div>
        <button type="button" className={`btn ${customer.status === "active" ? "btn-danger" : "btn-success"}`} onClick={() => setConfirm(true)}>
          <Icon name={customer.status === "active" ? "ban" : "check"} size={14} /> {customer.status === "active" ? "Deactivate account" : "Activate account"}
        </button>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Songs Played" value={stats.plays} icon="music" tone="pink" />
        <StatCard label="Total Spent" value={formatPeso(stats.spent)} icon="creditCard" tone="orange" />
        <StatCard label="Favorites" value={stats.favorites} icon="heart" tone="green" />
        <StatCard label="Queue" value={stats.queue} icon="list" tone="purple" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="panel">
          <header className="px-5 pt-5"><h2 className="text-[0.95rem] font-bold text-white">Songs played</h2><p className="mt-0.5 text-xs text-[#9a93c4]">Latest play history for this customer</p></header>
          <div className="p-4 pt-3">
            {plays.length === 0 ? (
              <EmptyState icon="music" title="No songs played yet" text="Completed karaoke songs show up here." />
            ) : (
              <ul className="scrollbar-thin max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
                {plays.map((p) => (
                  <li key={p.id} className="flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pink-500/15 text-pink-300"><Icon name="music" size={14} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-white">{p.title} <span className="font-normal text-[#9a93c4]">· {p.artist}</span></p>
                      <p className="text-[10px] text-[#8d86b8]">{formatDateTime(p.played_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        

        <section className="panel">
          <header className="px-5 pt-5"><h2 className="text-[0.95rem] font-bold text-white">Payments &amp; favorites</h2><p className="mt-0.5 text-xs text-[#9a93c4]">Completed payments and saved songs</p></header>
          <div className="space-y-4 p-4 pt-3">
            {payments.length === 0 ? <p className="text-xs text-[#8d86b8]">No payments recorded yet.</p> : (
              <ul className="space-y-1.5">
                {payments.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-black/20 px-3 py-2 text-xs">
                    <span className="text-[#b6b0dc]">{formatDateTime(p.paid_at)} <span className="text-[#8d86b8]">· {p.method}</span></span>
                    <span className="flex items-center gap-2"><span className="font-bold text-orange-300">{formatPeso(p.amount)}</span><StatusBadge status={p.status} /></span>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <p className="label">Favorites</p>
              {favorites.length === 0 ? <p className="text-xs text-[#8d86b8]">No favorite songs yet.</p> : (
                <div className="flex flex-wrap gap-1.5">
                  {favorites.map((f) => <Badge key={f.id} tone="pink"><Icon name="heart" size={11} /> {f.title} · {f.artist}</Badge>)}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirm}
        title={customer.status === "active" ? "Deactivate this customer account?" : "Activate this customer account?"}
        message={customer.status === "active" ? <><b className="text-white">{customer.name}</b> will be signed out and blocked from signing in.</> : <><b className="text-white">{customer.name}</b> can sign in again.</>}
        confirmLabel={busy ? "Saving…" : customer.status === "active" ? "Deactivate account" : "Activate account"}
        tone={customer.status === "active" ? "danger" : "primary"}
        busy={busy}
        onConfirm={toggle}
        onClose={() => setConfirm(false)}
      />
      <span className="hidden">{formatClock(0)}</span>
    </div>
  );
}
