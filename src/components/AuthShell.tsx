import type { ReactNode } from "react";
import { BrandMark } from "./Brand";
import { Icon } from "./Icon";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.02fr_1fr]">
      <aside className="viewer-bg relative hidden overflow-hidden border-r border-violet-400/10 p-10 lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute -left-24 top-24 h-72 w-72 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-16 bottom-16 h-80 w-80 rounded-full bg-violet-600/25 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <BrandMark size={42} />
          <div>
            <p className="brand-text text-2xl font-black tracking-tight">Caraoke</p>
            <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-[#9a93c4]">Karaoke Studio</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[0.7rem] font-semibold text-violet-200">
            <span className="live-dot" /> 12 rooms · live queue · synchronized lyrics
          </p>
          <h2 className="text-4xl font-black leading-[1.08] tracking-tight text-white xl:text-[2.75rem]">
            Where every room <span className="brand-text">finds its voice.</span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-[#b6b0dc]">
            One platform for the front desk and the stage. Track rooms, bookings and revenue — then step up to the mic and follow the lyrics as they light up.
          </p>
          <ul className="mt-7 space-y-3 text-sm text-[#d5d0f2]">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pink-500/15 text-pink-300"><Icon name="mic" size={15} /></span>
              <span><b className="text-white">Timed karaoke lyrics</b> that follow the real audio position, line by line and word by word.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><Icon name="list" size={15} /></span>
              <span><b className="text-white">Shared room queue</b> — requests appear on the customer screen and the admin dashboard at the same time.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-400/15 text-orange-300"><Icon name="chart" size={15} /></span>
              <span><b className="text-white">Real business numbers</b> — revenue, room use, reservations and inventory from one database.</span>
            </li>
          </ul>
        </div>

        <div className="relative flex items-end gap-1.5 opacity-80" aria-hidden="true">
          {[30, 55, 42, 70, 90, 60, 80, 48, 64, 36, 76, 52, 86, 44, 68, 58, 92, 40, 74, 50].map((h, i) => (
            <span key={i} className="w-1.5 rounded-full bg-gradient-to-t from-violet-500/70 to-pink-400/80" style={{ height: `${h * 0.6}px` }} />
          ))}
          <span className="ml-3 text-[0.68rem] font-medium uppercase tracking-[0.2em] text-[#8d86b8]">Original demo sessions included</span>
        </div>
      </aside>

      <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark size={38} />
            <div>
              <p className="brand-text text-xl font-black tracking-tight">Caraoke</p>
              <p className="text-[0.58rem] font-semibold uppercase tracking-[0.22em] text-[#9a93c4]">Karaoke Studio</p>
            </div>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-[1.7rem]">{title}</h1>
          <p className="mt-1.5 text-sm text-[#9a93c4]">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-sm text-[#9a93c4]">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
