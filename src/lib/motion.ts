import type { Transition, Variants } from "motion/react";

/**
 * Vocabulario de movimiento compartido.
 *
 * Regla única e innegociable: solo se animan `transform` y `opacity`.
 * Nada que provoque layout o paint durante el scroll. Es lo que separa
 * una interfaz que "se siente cara" de una que da tirones en un móvil de gama media.
 */

export const spring: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 32,
  mass: 0.9,
};

export const springSoft: Transition = {
  type: "spring",
  stiffness: 220,
  damping: 30,
  mass: 1,
};

export const springSnappy: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 34,
  mass: 0.6,
};

export const easeOutExpo: Transition = {
  duration: 0.62,
  ease: [0.16, 1, 0.3, 1],
};

/** Entrada desde abajo. La distancia es corta a propósito: elegancia, no espectáculo. */
export const riseVariants: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: easeOutExpo },
};

export const fadeVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.5 } },
};

export const scaleInVariants: Variants = {
  hidden: { opacity: 0, scale: 0.94 },
  visible: { opacity: 1, scale: 1, transition: springSoft },
};

export const slideFromLeftVariants: Variants = {
  hidden: { opacity: 0, x: -22 },
  visible: { opacity: 1, x: 0, transition: easeOutExpo },
};

export const slideFromRightVariants: Variants = {
  hidden: { opacity: 0, x: 22 },
  visible: { opacity: 1, x: 0, transition: easeOutExpo },
};

/** Contenedor que escalona a sus hijos. */
export function staggerVariants(stagger = 0.07, delayChildren = 0): Variants {
  return {
    hidden: {},
    visible: {
      transition: { staggerChildren: stagger, delayChildren },
    },
  };
}

/** Aparición de una alerta crítica: rápida, con un rebote mínimo que llama la atención. */
export const alertVariants: Variants = {
  hidden: { opacity: 0, y: -12, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: springSnappy },
  exit: { opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.18 } },
};

/** Fragmento de transcripción que entra en vivo. */
export const transcriptChunkVariants: Variants = {
  hidden: { opacity: 0, y: 10, filter: "blur(2px)" },
  visible: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
  },
};

/** Margen de disparo del viewport: entra un poco antes de ser visible del todo. */
export const viewportOnce = { once: true, margin: "-12% 0px -12% 0px" } as const;
