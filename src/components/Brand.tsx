import Link from "next/link";
import { Icon } from "./Icon";

export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-xl text-white shadow-[0_8px_24px_-8px_rgba(168,85,247,0.9)]"
      style={{ width: size, height: size, background: "linear-gradient(135deg,#8b5cf6,#ec4899)" }}
    >
      <Icon name="mic" size={Math.round(size * 0.52)} strokeWidth={2} />
    </span>
  );
}

export function BrandLogo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 no-underline">
      <BrandMark size={36} />
      {!compact && (
        <span className="leading-none">
          <span className="brand-text block text-[1.18rem] font-black tracking-tight">Caraoke</span>
          <span className="mt-0.5 block text-[0.6rem] font-semibold uppercase tracking-[0.22em] text-[#8d86b8]">Karaoke Studio</span>
        </span>
      )}
    </Link>
  );
}
