import { cn } from "@/lib/utils";
import { site } from "@/config/site";

/**
 * Marca de Amaranto.
 *
 * Una roseta de seis pétalos construida con tres elipses rotadas: la flor que
 * no se marchita. Leída de otra forma es también un iris y un escudo — las tres
 * lecturas que queremos. Geometría pura, así que es nítida a 16px y a 512px.
 */
export function AmarantoMark({
  className,
  gradientId = "amaranto-mark",
}: {
  className?: string;
  /** Debe ser único si hay varias marcas en la misma página. */
  gradientId?: string;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("size-8", className)}
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--amethyst-soft)" />
          <stop offset="0.55" stopColor="var(--amethyst)" />
          <stop offset="1" stopColor="var(--orchid)" />
        </linearGradient>
      </defs>
      <g
        stroke={`url(#${gradientId})`}
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.95"
      >
        <ellipse cx="16" cy="16" rx="5.9" ry="12.2" />
        <ellipse cx="16" cy="16" rx="5.9" ry="12.2" transform="rotate(60 16 16)" />
        <ellipse cx="16" cy="16" rx="5.9" ry="12.2" transform="rotate(120 16 16)" />
      </g>
      <circle cx="16" cy="16" r="3.1" fill={`url(#${gradientId})`} />
    </svg>
  );
}

export function AmarantoWordmark({
  className,
  markClassName,
  showTagline = false,
  gradientId,
}: {
  className?: string;
  markClassName?: string;
  showTagline?: boolean;
  gradientId?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <AmarantoMark className={cn("size-8", markClassName)} gradientId={gradientId} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[1.0625rem] font-bold tracking-tight text-foreground">
          {site.name}
        </span>
        {showTagline ? (
          <span className="mt-1 font-serif text-[0.8125rem] text-ink-3 italic">
            {site.tagline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
