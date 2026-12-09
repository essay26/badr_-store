import type { Settings } from "@/lib/types";

/** Wordmark: the uploaded logo if there is one, otherwise the brand name set in type. */
export function Logo({
  settings,
  tone = "dark",
  size = "md",
}: {
  settings: Pick<Settings, "brand_name_ar" | "brand_name_en" | "logo_url">;
  tone?: "dark" | "light";
  size?: "md" | "lg";
}) {
  const ink = tone === "light" ? "text-cream" : "text-olive-900";
  if (settings.logo_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={settings.logo_url}
        alt={`${settings.brand_name_ar} ${settings.brand_name_en}`}
        className={size === "lg" ? "h-16 w-auto" : "h-10 w-auto"}
      />
    );
  }
  return (
    <span className={`flex items-center gap-2.5 ${ink}`} aria-label={`${settings.brand_name_ar} ${settings.brand_name_en}`}>
      <span
        aria-hidden
        className={`${size === "lg" ? "h-9 w-9" : "h-7 w-7"} rounded-full bg-gradient-to-br from-gold-300 to-gold-600 shadow-[inset_-3px_-3px_6px_rgba(0,0,0,.18)]`}
      />
      <span className="flex items-baseline gap-2">
        <span className={`font-display font-bold leading-none ${size === "lg" ? "text-4xl" : "text-[28px]"}`}>{settings.brand_name_ar}</span>
        <span
          className={`ltr font-latin font-semibold leading-none tracking-[0.28em] ${size === "lg" ? "text-xl" : "text-[15px]"} ${
            tone === "light" ? "text-gold-300" : "text-gold-600"
          }`}
        >
          {settings.brand_name_en}
        </span>
      </span>
    </span>
  );
}

type Pt = { x: number; y: number };
function bez(t: number, p0: Pt, p1: Pt, p2: Pt, p3: Pt): Pt {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** A drawn olive branch (leaves along a curved stem). Decorative only. */
export function OliveBranch({ className = "", leaf = "#869a4a", olive = "#b8964a", flip = false }: { className?: string; leaf?: string; olive?: string; flip?: boolean }) {
  const p0 = { x: 40, y: 560 };
  const p1 = { x: 120, y: 380 };
  const p2 = { x: 260, y: 220 };
  const p3 = { x: 430, y: 40 };
  const leaves: { x: number; y: number; r: number; s: number; o: number }[] = [];
  const N = 13;
  for (let i = 1; i <= N; i++) {
    const t = i / (N + 1);
    const pt = bez(t, p0, p1, p2, p3);
    const nx = bez(Math.min(1, t + 0.02), p0, p1, p2, p3);
    const ang = (Math.atan2(nx.y - pt.y, nx.x - pt.x) * 180) / Math.PI;
    const side = i % 2 === 0 ? 1 : -1;
    const scale = 1.25 - t * 0.55;
    leaves.push({ x: pt.x, y: pt.y, r: ang + side * 52, s: scale, o: 0.72 + ((i * 37) % 28) / 100 });
  }
  const tip = bez(1, p0, p1, p2, p3);
  const tipAng = 0;
  return (
    <svg viewBox="0 0 500 600" className={className} aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d={`M${p0.x} ${p0.y} C${p1.x} ${p1.y} ${p2.x} ${p2.y} ${p3.x} ${p3.y}`} fill="none" stroke={leaf} strokeWidth="3" strokeLinecap="round" opacity=".9" />
      {leaves.map((l, i) => (
        <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.r}) scale(${l.s})`} opacity={l.o}>
          <path d="M0 0 C12 -17 52 -17 78 0 C52 17 12 17 0 0Z" fill={leaf} />
          <path d="M4 0 H70" stroke="#141a0b" strokeOpacity=".28" strokeWidth="1.2" />
        </g>
      ))}
      {[3, 6, 9].map((n, i) => {
        const pt = bez(n / (N + 1), p0, p1, p2, p3);
        return <ellipse key={i} cx={pt.x + (i % 2 ? 16 : -18)} cy={pt.y + 22} rx="9" ry="12" fill={olive} opacity=".95" transform={`rotate(${i % 2 ? 20 : -20} ${pt.x} ${pt.y})`} />;
      })}
      <g transform={`translate(${tip.x} ${tip.y}) rotate(${tipAng - 52}) scale(.8)`} opacity=".85">
        <path d="M0 0 C12 -17 52 -17 78 0 C52 17 12 17 0 0Z" fill={leaf} />
      </g>
    </svg>
  );
}

/** Shown where a product/category has no photo yet. Not a product picture — just a quiet brand panel. */
export function ImagePlaceholder({ label }: { label?: string }) {
  return (
    <div className="pattern-leaf flex h-full w-full items-center justify-center bg-beige-100" role="img" aria-label={label ? `لا توجد صورة بعد: ${label}` : "لا توجد صورة بعد"}>
      <span className="h-10 w-10 rounded-full bg-gradient-to-br from-gold-300 to-gold-600 opacity-70" />
    </div>
  );
}
