"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion, animate } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Contador que se anima al entrar en pantalla.
 * Usa `tabular-nums` para que el ancho no salte mientras cuenta.
 */
export function AnimatedNumber({
  value,
  duration = 1.2,
  decimals = 0,
  suffix = "",
  prefix = "",
  className,
}: {
  value: number;
  duration?: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const reduced = useReducedMotion();
  const [animatedValue, setAnimatedValue] = useState(0);

  useEffect(() => {
    if (!inView || reduced) return;
    const controls = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: setAnimatedValue,
    });
    return () => controls.stop();
  }, [inView, value, duration, reduced]);

  // Con movimiento reducido se muestra el valor final directamente, en lugar
  // de escribirlo en el estado desde el efecto: es un valor derivado, no una
  // animación, y así no provoca un renderizado en cascada.
  const display = reduced ? value : animatedValue;

  return (
    <span ref={ref} className={cn("tabular-nums", className)} data-numeric>
      {prefix}
      {display.toLocaleString("es-GT", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}
