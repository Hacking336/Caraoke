"use client";

import { useState } from "react";
import { api, usePoll } from "@/lib/client";
import { formatPeso, formatPrettyDate } from "@/lib/time";
import { Icon } from "./Icon";
import { Spinner, Tabs } from "./ui";

export type RevenueBucket = { key: string; label: string; short: string; total: number; count: number };
export type RevenueData = {
  period: "daily" | "weekly" | "monthly" | "yearly";
  from: string;
  to: string;
  buckets: RevenueBucket[];
  total: number;
  count: number;
  average: number;
};

const BAR_TONES: Record<string, string> = {
  orange: "linear-gradient(180deg,#fdba74,#f97316)",
  purple: "linear-gradient(180deg,#c084fc,#8b5cf6)",
  pink: "linear-gradient(180deg,#f9a8d4,#ec4899)",
  green: "linear-gradient(180deg,#6ee7b7,#10b981)",
};

export function BarChart({
  buckets,
  tone = "orange",
  height = 210,
  valueFormatter = (v: number) => formatPeso(v),
}: {
  buckets: RevenueBucket[];
  tone?: "orange" | "purple" | "pink" | "green";
  height?: number;
  valueFormatter?: (value: number) => string;
}) {
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const labelStep = Math.max(1, Math.ceil(buckets.length / 8));
  return (
    <div className="w-full">
      <div className="flex items-stretch gap-[3px]" style={{ height }}>
        {buckets.map((b, i) => {
          const h = b.total > 0 ? Math.max(3, (b.total / max) * 100) : 0;
          return (
            <div key={b.key + i} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
              <div
                className="w-full rounded-t-[5px] transition-all duration-300 group-hover:brightness-125"
                style={{ height: `${h}%`, background: b.total > 0 ? BAR_TONES[tone] : "rgba(148,130,255,.12)", minHeight: b.total > 0 ? 3 : 2 }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden -translate-x-1/2 group-hover:block">
                <div className="w-max max-w-[220px] rounded-xl border border-violet-400/25 bg-[#0d0b20] px-3 py-2 text-left shadow-2xl">
                  <p className="text-[11px] font-semibold text-white">{b.label}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-orange-300">{valueFormatter(b.total)}</p>
                  <p className="text-[10px] text-[#9a93c4]">{b.count} completed payment{b.count === 1 ? "" : "s"}</p>
                </div>
              </div>
            </div>
          );
        })}
        {buckets.length === 0 && <div className="flex flex-1 items-center justify-center text-xs text-[#8d86b8]">No data for this range.</div>}
      </div>
      <div className="mt-2 flex gap-[3px]">
        {buckets.map((b, i) => (
          <div key={b.key + i} className="min-w-0 flex-1 truncate text-center text-[10px] text-[#8d86b8]" title={b.label}>
            {i % labelStep === 0 || i === buckets.length - 1 ? b.short : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

export function RevenueChart({ initial }: { initial?: RevenueData }) {
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "yearly">("daily");
  const [fromInput, setFromInput] = useState("");
  const [toInput, setToInput] = useState("");
  const [range, setRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const query = new URLSearchParams({ period });
  if (range.from) query.set("from", range.from);
  if (range.to) query.set("to", range.to);
  const { data, loading, error, refresh } = usePoll<RevenueData>(`/api/admin/revenue?${query.toString()}`, 8000);
  const view: RevenueData | null = data ?? (period === "daily" && !range.from && !range.to ? initial ?? null : null);

  const applyRange = () => {
    if (fromInput && toInput && fromInput > toInput) {
      setRange({ from: toInput, to: fromInput });
    } else {
      setRange({ from: fromInput, to: toInput });
    }
  };
  const clearRange = () => {
    setFromInput("");
    setToInput("");
    setRange({ from: "", to: "" });
  };
  const switchPeriod = (next: string) => {
    setPeriod(next as typeof period);
    setFromInput("");
    setToInput("");
    setRange({ from: "", to: "" });
  };

  const periods: { id: string; label: string }[] = [
    { id: "daily", label: "Daily" },
    { id: "weekly", label: "Weekly" },
    { id: "monthly", label: "Monthly" },
    { id: "yearly", label: "Yearly" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={periods} value={period} onChange={switchPeriod} />
        <button type="button" className="icon-btn" onClick={() => refresh()} title="Refresh revenue" aria-label="Refresh revenue">
          <Icon name="refresh" size={15} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Total revenue</p>
          <p className="text-2xl font-extrabold tracking-tight text-orange-300">{formatPeso(view?.total ?? 0)}</p>
        </div>
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Completed payments</p>
          <p className="text-lg font-bold text-white">{view?.count ?? 0}</p>
        </div>
        <div>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-[#9a93c4]">Average payment</p>
          <p className="text-lg font-bold text-white">{formatPeso(view?.average ?? 0)}</p>
        </div>
        {view && (
          <p className="ml-auto text-[11px] text-[#8d86b8]">
            {formatPrettyDate(view.from)} – {formatPrettyDate(view.to)} · completed payments only
          </p>
        )}
      </div>

      <div className="mt-4 rounded-xl border border-violet-400/10 bg-black/20 p-3 sm:p-4">
        {error && !view ? (
          <div className="flex flex-col items-center gap-2 py-10 text-xs text-rose-200">
            <Icon name="alert" size={18} /> {error}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => refresh()}>Try again</button>
          </div>
        ) : !view ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-[#8d86b8]">
            <Spinner size={16} /> Loading revenue…
          </div>
        ) : (
          <BarChart buckets={view.buckets} tone="orange" height={200} />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="label">From</span>
          <input type="date" className="input input-sm" value={fromInput} max={toInput || undefined} onChange={(e) => setFromInput(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">To</span>
          <input type="date" className="input input-sm" value={toInput} min={fromInput || undefined} onChange={(e) => setToInput(e.target.value)} />
        </label>
        <button type="button" className="btn btn-primary btn-sm" onClick={applyRange}>
          <Icon name="calendar" size={14} /> Apply range
        </button>
        {(range.from || range.to) && (
          <button type="button" className="btn btn-outline btn-sm" onClick={clearRange}>
            Clear
          </button>
        )}
        <span className="ml-auto text-[11px] text-[#8d86b8]">Range filters apply to the selected period.</span>
      </div>
    </div>
  );
}

export { api };
