"use client";

import { useEffect, type ReactNode } from "react";
import { Icon } from "./Icon";

export type Tone = "green" | "purple" | "pink" | "blue" | "orange" | "red" | "slate" | "amber";

export function Card({
  children,
  className = "",
  title,
  subtitle,
  action,
  icon,
  padded = true,
}: {
  children?: ReactNode;
  className?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  icon?: string;
  padded?: boolean;
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-1">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
                <Icon name={icon} size={17} />
              </span>
            )}
            <div className="min-w-0">
              <h2 className="text-[0.95rem] font-bold tracking-tight text-white">{title}</h2>
              {subtitle && <p className="mt-0.5 text-xs text-[#9a93c4]">{subtitle}</p>}
            </div>
          </div>
          {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Badge({ tone = "slate", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>;
}

const STATUS_MAP: Record<string, { tone: Tone; label?: string }> = {
  available: { tone: "green" },
  active: { tone: "green" },
  completed: { tone: "green" },
  approved: { tone: "green" },
  paid: { tone: "green" },
  added: { tone: "green" },
  licensed: { tone: "green" },
  occupied: { tone: "pink" },
  playing: { tone: "pink" },
  checked_in: { tone: "pink" },
  reserved: { tone: "blue" },
  demo: { tone: "purple" },
  pending: { tone: "amber" },
  unpaid: { tone: "amber" },
  maintenance: { tone: "orange" },
  rejected: { tone: "red" },
  cancelled: { tone: "red" },
  skipped: { tone: "red" },
  removed: { tone: "red" },
  refunded: { tone: "red" },
  inactive: { tone: "slate" },
  unavailable: { tone: "slate", label: "No licensed audio" },
  retired: { tone: "slate" },
  stopped: { tone: "slate" },
  paused: { tone: "amber" },
  admin: { tone: "purple" },
  customer: { tone: "blue" },
  Gold: { tone: "orange" },
  Silver: { tone: "slate" },
  Regular: { tone: "slate" },
};

export function statusTone(status: string): Tone {
  return STATUS_MAP[status]?.tone ?? "slate";
}

export function StatusBadge({ status, tone, label }: { status: string; tone?: Tone; label?: string }) {
  const mapped = STATUS_MAP[status];
  const text = label ?? mapped?.label ?? status.replace(/_/g, " ");
  return <Badge tone={tone ?? mapped?.tone ?? "slate"}>{text}</Badge>;
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  tone = "purple",
  delta,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: string;
  tone?: Tone;
  delta?: { value: number | null; label?: string };
}) {
  const iconBg: Record<Tone, string> = {
    green: "bg-emerald-400/15 text-emerald-300",
    purple: "bg-violet-500/15 text-violet-300",
    pink: "bg-pink-500/15 text-pink-300",
    blue: "bg-sky-400/15 text-sky-300",
    orange: "bg-orange-400/15 text-orange-300",
    red: "bg-rose-500/15 text-rose-300",
    slate: "bg-slate-400/10 text-slate-300",
    amber: "bg-amber-400/10 text-amber-300",
  };
  return (
    <div className="panel panel-hover relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-[#9a93c4]">{label}</p>
          <p className="mt-2 truncate text-2xl font-extrabold tracking-tight text-white">{value}</p>
          {sub && <p className="mt-1 text-xs text-[#9a93c4]">{sub}</p>}
        </div>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${iconBg[tone]}`}>
          <Icon name={icon} size={21} />
        </span>
      </div>
      {delta && delta.value !== null && delta.value !== undefined && (
        <p className={`mt-3 inline-flex items-center gap-1 text-xs font-semibold ${delta.value >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
          <Icon name={delta.value >= 0 ? "arrowUp" : "arrowDown"} size={13} />
          {Math.abs(delta.value)}% {delta.label ?? "vs yesterday"}
        </p>
      )}
    </div>
  );
}

export function EmptyState({
  icon = "sparkles",
  title,
  text,
  children,
  className = "",
}: {
  icon?: string;
  title: string;
  text?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-violet-400/20 px-6 py-10 text-center ${className}`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/12 text-violet-300">
        <Icon name={icon} size={22} />
      </span>
      <h3 className="mt-3 text-sm font-bold text-white">{title}</h3>
      {text && <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#9a93c4]">{text}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function Spinner({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`animate-spin ${className}`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl px-6 py-14 text-sm text-[#9a93c4]">
      <Spinner size={26} className="text-violet-300" />
      {label}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-400/25 bg-rose-500/5 px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-300">
        <Icon name="alert" size={20} />
      </span>
      <p className="text-sm text-rose-100">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
          <Icon name="refresh" size={14} /> Try again
        </button>
      )}
    </div>
  );
}

export function LiveBadge({ label = "Live sync" }: { label?: string }) {
  return (
    <span className="badge badge-green">
      <span className="live-dot" /> {label}
    </span>
  );
}

export function ProgressBar({ value, max, tone = "purple", className = "" }: { value: number; max: number; tone?: "purple" | "pink" | "orange" | "green"; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const colors: Record<string, string> = {
    purple: "linear-gradient(90deg,#8b5cf6,#c084fc)",
    pink: "linear-gradient(90deg,#ec4899,#f472b6)",
    orange: "linear-gradient(90deg,#fb923c,#fdba74)",
    green: "linear-gradient(90deg,#34d399,#6ee7b7)",
  };
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-violet-400/12 ${className}`}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: colors[tone] }} />
    </div>
  );
}

export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: string; label: ReactNode; count?: number }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl border border-violet-400/10 bg-black/20 p-1" role="tablist">
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              active ? "bg-violet-500/25 text-white shadow-[inset_0_0_0_1px_rgba(168,85,247,.4)]" : "text-[#a79fd0] hover:bg-white/5 hover:text-white"
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? "bg-violet-400/30 text-white" : "bg-white/5 text-[#9a93c4]"}`}>{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className={`panel flex max-h-[92vh] w-full flex-col overflow-hidden rounded-b-none sm:rounded-b-[1.25rem] ${maxWidth}`}>
        <div className="flex items-start justify-between gap-4 border-b border-violet-400/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#9a93c4]">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn shrink-0" onClick={onClose} aria-label="Close dialog">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-violet-400/10 bg-black/20 px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={busy}>
            {busy && <Spinner size={14} />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-[#c9c3e8]">{message}</div>
    </Modal>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-[#8d86b8]">{hint}</span>}
    </label>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#9a93c4]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
