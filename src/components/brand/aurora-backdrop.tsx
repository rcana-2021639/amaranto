import { cn } from "@/lib/utils";

/**
 * Telón de fondo. Tres radiales difuminados que se desplazan muy lentamente.
 *
 * Es una sola capa fija animada por `transform`, así que el compositor la
 * resuelve en GPU y el scroll no la toca. La animación dura 34s: si la notas,
 * es demasiado rápida.
 */
export function AuroraBackdrop({
  className,
  animated = true,
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <div
      aria-hidden
      className={cn("aurora-backdrop", animated && "animate-aurora", className)}
    />
  );
}

/** Rejilla clínica que se desvanece hacia abajo. Da estructura sin ensuciar. */
export function GridBackdrop({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 -z-10 h-[60vh] grid-lines",
        className,
      )}
    />
  );
}
