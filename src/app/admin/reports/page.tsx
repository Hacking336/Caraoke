"use client";

import { useState } from "react";
import { BarChart, type RevenueData } from "@/components/Charts";
import { Icon } from "@/components/Icon";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, ProgressBar, StatCard, StatusBadge, Tabs } from "@/components/ui";
import { usePoll } from "@/lib/client";
import { formatDateTime, formatPeso } from "@/lib/format-extra";

type ReportData = {
  generatedAt: string;
  revenue: { daily: RevenueData; weekly: RevenueData; monthly: RevenueData; yearly: RevenueData };
  roomUtilization: { roomId: number; name: string; status: string; is_active: number; sessions: number; hours: number; utilization: number; revenue: number }[];
  utilizationDays: number;
  popular: { rank: number; songId: number; plays: number; title: string; artist: string }[];
  popular30: { song_id: number; plays: number; title: string; artist: string }[];
  customerActivity: { id: number; name: string; email: string; sessions: number; plays: number; spent: number; last_visit: string | null }[];
  reservationSummary: { status: string; count: number }[];
  upcomingReservations: number;
  totals: { revenue: number; sessions: number; plays: number };
};

const PERIOD_NOTES: Record<string, string> = {
  daily: "Daily revenue · last 7 days (Manila time)",
  weekly: "Weekly revenue · last 8 weeks",
  monthly: "Monthly revenue · last 12 months",
  yearly: "Yearly revenue · last 3 years",
};

export default function AdminReportsPage() {
  const { data, error, loading, refresh } = usePoll<ReportData>("/api/admin/reports", 15000);
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "yearly">("daily");

  if (loading && !data) {
    return <div className="panel"><LoadingBlock label="Building reports…" /></div>;
  }
  if (error && !data) return <ErrorBlock message={error} onRetry={() => refresh()} />;
  if (!data) return null;

  const rev = data.revenue[period];
  const reservationCount = (status: string) => data.reservationSummary.find((r) => r.status === status)?.count ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        subtitle="Revenue, room utilization, popular songs, customer activity and reservations — all from completed records."
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>
            <Icon name="refresh" size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Revenue (all time)" value={formatPeso(data.totals.revenue)} sub="Completed payments" icon="creditCard" tone="orange" />
        <StatCard label="Total Sessions" value={data.totals.sessions} sub="Recorded karaoke sessions" icon="door" tone="purple" />
        <StatCard label="Songs Played" value={data.totals.plays} sub="Completed plays in history" icon="music" tone="pink" />
        <StatCard label="Upcoming Reservations" value={data.upcomingReservations} sub="Pending or approved · next 7 days" icon="calendar" tone="blue" />
      </div>

      <section className="panel">
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-[0.95rem] font-bold text-white">Revenue report</h2>
            <p className="mt-0.5 text-xs text-[#9a93c4]">{PERIOD_NOTES[period]}</p>
          </div>
          <Tabs
            tabs={[
              { id: "daily", label: "Daily" },
              { id: "weekly", label: "Weekly" },
              { id: "monthly", label: "Monthly" },
              { id: "yearly", label: "Yearly" },
            ]}
            value={period}
            onChange={(v) => setPeriod(v as typeof period)}
          />
        </header>
        <div className="p-5 pt-4">
          <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
            <div><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Total</p><p className="text-2xl font-extrabold text-orange-300">{formatPeso(rev.total)}</p></div>
            <div><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Payments</p><p className="text-xl font-bold text-white">{rev.count}</p></div>
            <div><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Average</p><p className="text-xl font-bold text-white">{formatPeso(rev.average)}</p></div>
            <div><p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Period</p><p className="text-xl font-bold text-white">{rev.from} → {rev.to}</p></div>
          </div>
          <div className="rounded-xl border border-violet-400/10 bg-black/20 p-3 sm:p-4">
            <BarChart buckets={rev.buckets} tone="orange" height={220} />
          </div>
        </div>
      </section>

      <section className="panel">
        <header className="px-5 pt-5">
          <h2 className="text-[0.95rem] font-bold text-white">Room utilization report</h2>
          <p className="mt-0.5 text-xs text-[#9a93c4]">Occupied hours vs. operating hours over the last {data.utilizationDays} days (active sessions count up to now)</p>
        </header>
        <div className="p-5 pt-4">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>Room</th><th>Status</th><th>Sessions</th><th>Hours used</th><th className="w-52">Utilization</th><th className="text-right">Session revenue</th></tr>
              </thead>
              <tbody>
                {data.roomUtilization.map((r) => (
                  <tr key={r.roomId}>
                    <td className="font-semibold text-white">{r.name}{!r.is_active && <span className="ml-1.5 text-[10px] text-[#8d86b8]">(inactive)</span>}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="font-bold">{r.sessions}</td>
                    <td className="tabular-nums">{r.hours} h</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <ProgressBar value={r.utilization} max={100} tone={r.utilization >= 60 ? "green" : r.utilization >= 30 ? "purple" : "orange"} className="flex-1" />
                        <span className="w-12 shrink-0 text-right text-xs font-bold tabular-nums text-white">{r.utilization}%</span>
                      </div>
                    </td>
                    <td className="text-right font-bold text-orange-300">{formatPeso(r.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="panel">
          <header className="px-5 pt-5"><h2 className="text-[0.95rem] font-bold text-white">Most popular songs · all time</h2><p className="mt-0.5 text-xs text-[#9a93c4]">Calculated from play history</p></header>
          <div className="p-4 pt-3">
            {data.popular.length === 0 ? <EmptyState icon="music" title="No plays yet" /> : (
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>#</th><th>Song</th><th className="text-right">Plays</th></tr></thead>
                  <tbody>
                    {data.popular.map((p) => (
                      <tr key={p.songId}>
                        <td className="w-8 font-black text-pink-300">{p.rank}</td>
                        <td><p className="font-semibold text-white">{p.title}</p><p className="text-[11px] text-[#8d86b8]">{p.artist}</p></td>
                        <td className="text-right text-sm font-bold text-pink-200">{p.plays}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <header className="px-5 pt-5"><h2 className="text-[0.95rem] font-bold text-white">Most popular songs · last 30 days</h2><p className="mt-0.5 text-xs text-[#9a93c4]">Recent trend across all rooms</p></header>
          <div className="p-4 pt-3">
            {data.popular30.length === 0 ? <EmptyState icon="music" title="No plays in the last 30 days" /> : (
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>#</th><th>Song</th><th className="text-right">Plays</th></tr></thead>
                  <tbody>
                    {data.popular30.map((p, i) => (
                      <tr key={p.song_id}>
                        <td className="w-8 font-black text-violet-300">{i + 1}</td>
                        <td><p className="font-semibold text-white">{p.title}</p><p className="text-[11px] text-[#8d86b8]">{p.artist}</p></td>
                        <td className="text-right text-sm font-bold text-violet-200">{p.plays}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section className="panel xl:col-span-2 overflow-hidden">
          <header className="px-5 pt-5"><h2 className="text-[0.95rem] font-bold text-white">Customer activity · last 30 days</h2><p className="mt-0.5 text-xs text-[#9a93c4]">Top customers by songs sung and spend</p></header>
          <div className="p-5 pt-4">
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Customer</th><th>Sessions</th><th>Songs sung</th><th>Spent</th><th>Last visit</th></tr></thead>
                <tbody>
                  {data.customerActivity.map((c) => (
                    <tr key={c.id}>
                      <td><p className="font-semibold text-white">{c.name}</p><p className="text-[11px] text-[#8d86b8]">{c.email}</p></td>
                      <td className="font-bold">{c.sessions}</td>
                      <td className="font-bold text-pink-200">{c.plays}</td>
                      <td className="font-bold text-orange-300">{formatPeso(c.spent)}</td>
                      <td className="whitespace-nowrap text-xs text-[#9a93c4]">{c.last_visit ? formatDateTime(c.last_visit) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="panel">
          <header className="px-5 pt-5"><h2 className="text-[0.95rem] font-bold text-white">Reservation report</h2><p className="mt-0.5 text-xs text-[#9a93c4]">All reservations grouped by status</p></header>
          <div className="space-y-2.5 p-5 pt-4">
            {["pending", "approved", "checked_in", "completed", "cancelled", "rejected"].map((s) => (
              <div key={s} className="flex items-center justify-between rounded-xl bg-black/20 px-3.5 py-2.5">
                <StatusBadge status={s} />
                <span className="text-base font-extrabold text-white">{reservationCount(s)}</span>
              </div>
            ))}
            <p className="pt-1 text-[11px] leading-relaxed text-[#8d86b8]">Report generated {formatDateTime(data.generatedAt)}. Revenue uses completed payments only; cancelled, pending and refunded payments are excluded.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
