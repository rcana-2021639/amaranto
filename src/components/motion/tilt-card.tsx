"use client";

import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import type { PointerEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Inclinación 3D sutil al pasar el puntero sobre la tarjeta.
 *
 * Nota deliberada: no hay ningún halo que persiga al cursor por la página.
 * El efecto vive dentro del propio elemento, se apoya solo en `transform`
 * y desaparece por completo en táctil y con `prefers-reduced-motion`.
 */
export function TiltCard({
  children,
  className,
  intensity = 6,
  scale = 1.012,
}: {
  children: ReactNode;
  className?: string;
  /** Grados máximos de giro. Por encima de 8 empieza a parecer un juguete. */
  intensity?: number;
  scale?: number;
}) {
  const reduced = useReducedMotion();

  const rotateX = useSpring(useMotionValue(0), { stiffness: 260, damping: 26 });
  const rotateY = useSpring(useMotionValue(0), { stiffness: 260, damping: 26 });
  const transform = useMotionTemplate`perspective(1100px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    rotateY.set(px * intensity * 2);
    rotateX.set(-py * intensity * 2);
  }

  function reset() {
    rotateX.set(0);
    rotateY.set(0);
  }

  return (
    <motion.div
      onPointerMove={handlePointerMove}
      onPointerLeave={reset}
      onPointerCancel={reset}
      style={{ transform, transformStyle: "preserve-3d" }}
      whileHover={{ scale }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
      className={cn("will-change-transform", className)}
    >
      {children}
    </motion.div>
  );
}
