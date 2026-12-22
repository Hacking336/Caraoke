const PALETTES: [string, string, string][] = [
  ["#3b0764", "#a21caf", "#f9a8d4"],
  ["#0c4a6e", "#7c3aed", "#38bdf8"],
  ["#4c1d95", "#db2777", "#fbcfe8"],
  ["#1e1b4b", "#6d28d9", "#c4b5fd"],
  ["#701a75", "#be185d", "#fdba74"],
  ["#172554", "#4338ca", "#a5b4fc"],
  ["#3f0d3f", "#c026d3", "#f0abfc"],
  ["#0f172a", "#0e7490", "#67e8f9"],
];

function hashString(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) % 1000003;
  return h;
}

export type ArtworkSong = {
  id?: number;
  title: string;
  artist?: string;
  artwork_url?: string | null;
  has_artwork?: number | boolean;
};

export function songArtworkSrc(song: ArtworkSong): string | null {
  if (song.artwork_url) return song.artwork_url;
  if (song.has_artwork && song.id) return `/api/songs/${song.id}/artwork`;
  return null;
}

export function initials(title: string): string {
  const words = title.replace(/[()[\]]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "♪";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function Artwork({
  song,
  size = 56,
  rounded = "rounded-xl",
  className = "",
  glow = false,
}: {
  song: ArtworkSong;
  size?: number;
  rounded?: string;
  className?: string;
  glow?: boolean;
}) {
  const src = songArtworkSrc(song);
  const style = { width: size, height: size, minWidth: size };
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={`${song.title} artwork`}
        style={style}
        className={`${rounded} object-cover border border-white/10 ${glow ? "glow" : ""} ${className}`}
      />
    );
  }
  const palette = PALETTES[hashString(song.title || "song") % PALETTES.length];
  const h = hashString((song.title || "") + (song.artist || ""));
  return (
    <div
      style={{
        ...style,
        background: `radial-gradient(circle at ${25 + (h % 40)}% ${20 + (h % 30)}%, ${palette[2]}cc 0%, transparent 45%), linear-gradient(140deg, ${palette[0]}, ${palette[1]})`,
      }}
      className={`${rounded} relative overflow-hidden border border-white/10 flex items-center justify-center shrink-0 ${glow ? "glow" : ""} ${className}`}
      aria-label={`${song.title} artwork`}
    >
      <span
        className="absolute rounded-full opacity-25"
        style={{
          width: size * 0.85,
          height: size * 0.85,
          border: `${Math.max(1, size / 40)}px solid rgba(255,255,255,.65)`,
          right: -size * 0.28,
          bottom: -size * 0.3,
        }}
      />
      <span
        className="absolute rounded-full opacity-20"
        style={{ width: size * 0.4, height: size * 0.4, background: palette[2], left: size * 0.08, top: size * 0.08, filter: "blur(6px)" }}
      />
      <span
        className="relative font-black tracking-tight text-white/95 select-none"
        style={{ fontSize: Math.max(11, size * 0.3), textShadow: "0 2px 12px rgba(0,0,0,.45)" }}
      >
        {initials(song.title || "♪")}
      </span>
    </div>
  );
}
