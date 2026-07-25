"use client";

import { motion, useReducedMotion, type Variants } from "motion/react";
import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  fadeVariants,
  riseVariants,
  scaleInVariants,
  slideFromLeftVariants,
  slideFromRightVariants,
  staggerVariants,
  viewportOnce,
} from "@/lib/motion";

const presets = {
  rise: riseVariants,
  fade: fadeVariants,
  scale: scaleInVariants,
  left: slideFromLeftVariants,
  right: slideFromRightVariants,
} satisfies Record<string, Variants>;

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Tipo de entrada. `rise` por defecto. */
  preset?: keyof typeof presets;
  delay?: number;
  as?: ElementType;
  id?: string;
};

/**
 * Envuelve cualquier bloque para que entre al aparecer en pantalla.
 * Si el usuario pidió menos movimiento en su sistema, no se anima nada.
 */
export function Reveal({
  children,
  className,
  preset = "rise",
  delay = 0,
  as = "div",
  id,
}: RevealProps) {
  const reduced = useReducedMotion();
  const MotionTag = motion[as as "div"];

  if (reduced) {
    const Tag = as;
    return (
      <Tag id={id} className={className}>
        {children}
      </Tag>
    );
  }

  return (
    <MotionTag
      id={id}
      className={className}
      variants={presets[preset]}
      initial="hidden"
      whileInView="visible"
      viewport={viewportOnce}
      transition={{ delay }}
    >
      {children}
    </MotionTag>
  );
}

type StaggerProps = {
  children: ReactNode;
  className?: string;
  stagger?: number;
  delayChildren?: number;
  as?: ElementType;
};

/** Contenedor: sus hijos `RevealItem` entran en cascada. */
export function Stagger({
  children,
  className,
  stagger = 0.07,
  delayChildren = 0,
  as = "div",
}: StaggerProps) {
  const reduced = useReducedMotion();
  const MotionTag = motion[as as "div"];

  if (reduced) {
    const Tag = as;
    return <Tag className={className}>{children}</Tag>;
  }

  return (
    <MotionTag
      className={className}
      variants={staggerVariants(stagger, delayChildren)}
      initial="hidden"
      whileInView="visible"
      viewport={viewportOnce}
    >
      {children}
    </MotionTag>
  );
}

export function RevealItem({
  children,
  className,
  preset = "rise",
  as = "div",
}: Omit<RevealProps, "delay">) {
  const reduced = useReducedMotion();
  const MotionTag = motion[as as "div"];

  if (reduced) {
    const Tag = as;
    return <Tag className={className}>{children}</Tag>;
  }

  return (
    <MotionTag className={cn(className)} variants={presets[preset]}>
      {children}
    </MotionTag>
  );
}
