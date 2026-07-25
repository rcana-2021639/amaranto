import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Botón base de Amaranto.
 *
 * Ningún botón es plano: todos tienen presión física (scale al pulsar),
 * respuesta al puntero y un anillo de foco visible. Las alturas parten de
 * 44px en el tamaño por defecto porque este producto se usa con el pulgar,
 * a veces con prisa y a veces por alguien con la vista cansada.
 */
const buttonVariants = cva(
  [
    "group/button relative inline-flex shrink-0 select-none items-center justify-center",
    "rounded-xl border border-transparent bg-clip-padding whitespace-nowrap",
    "font-sans font-semibold outline-none",
    "transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-200",
    "[transition-timing-function:var(--ease-out-expo)]",
    "focus-visible:ring-[3px] focus-visible:ring-ring/55 focus-visible:border-ring",
    "active:scale-[0.97] active:duration-75",
    "disabled:pointer-events-none disabled:opacity-45 disabled:saturate-50",
    "aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/25",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[1.15em]",
  ].join(" "),
  {
    variants: {
      variant: {
        /** Acción principal: amatista con profundidad y barrido de brillo. */
        default: [
          "sheen text-primary-foreground",
          "bg-[linear-gradient(140deg,var(--amethyst)_0%,var(--primary)_55%,var(--amethyst-deep)_100%)]",
          "shadow-[0_1px_0_0_oklch(1_0_0/0.18)_inset,0_8px_24px_-10px_var(--amethyst-shadow)]",
          "hover:shadow-[0_1px_0_0_oklch(1_0_0/0.22)_inset,0_12px_34px_-10px_var(--amethyst-shadow)]",
          "hover:brightness-110",
        ].join(" "),
        /** Emergencia: rojo sólido, imposible de confundir, área generosa. */
        critical: [
          "text-white",
          "bg-[linear-gradient(140deg,var(--triage-red)_0%,var(--critical)_60%,oklch(0.42_0.18_18)_100%)]",
          "shadow-[0_1px_0_0_oklch(1_0_0/0.18)_inset,0_8px_28px_-10px_color-mix(in_oklab,var(--critical)_60%,transparent)]",
          "hover:brightness-110 focus-visible:ring-critical/50",
        ].join(" "),
        success: [
          "text-white",
          "bg-[linear-gradient(140deg,var(--stable-strong)_0%,color-mix(in_oklab,var(--stable-strong)_78%,black)_100%)]",
          "shadow-[0_1px_0_0_oklch(1_0_0/0.16)_inset,0_8px_24px_-12px_color-mix(in_oklab,var(--stable)_60%,transparent)]",
          "hover:brightness-110 focus-visible:ring-stable/50",
        ].join(" "),
        secondary:
          "bg-surface-2 text-foreground border-border hover:bg-surface-3 hover:border-border-strong",
        outline:
          "border-border-strong bg-surface/40 text-foreground hover:bg-surface-2 hover:border-amethyst/60 hover:text-foreground",
        ghost: "text-ink-2 hover:bg-surface-2 hover:text-foreground",
        /** Cristal: para superponer sobre imágenes o el telón aurora. */
        glass: "glass text-foreground hover:bg-surface-2/80 hover:border-amethyst/40",
        destructive:
          "border-critical/35 bg-critical/12 text-critical-soft hover:bg-critical/20 hover:border-critical/55 focus-visible:ring-critical/40",
        link: "h-auto rounded-sm px-0 text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        xs: "h-7 gap-1.5 rounded-lg px-2.5 text-xs",
        sm: "h-9 gap-1.5 rounded-lg px-3 text-[0.8125rem]",
        default: "h-11 gap-2 px-4 text-sm",
        lg: "h-[3.25rem] gap-2.5 rounded-2xl px-6 text-[0.9375rem]",
        /** Emergencia / pantallas de estrés: enorme a propósito. */
        xl: "h-16 gap-3 rounded-2xl px-8 text-base sm:text-lg",
        icon: "size-11",
        "icon-xs": "size-7 rounded-lg",
        "icon-sm": "size-9 rounded-lg",
        "icon-lg": "size-[3.25rem] rounded-2xl",
      },
      full: {
        true: "w-full",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      full: false,
    },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Muestra un spinner y bloquea el control sin cambiar su ancho. */
    loading?: boolean;
    loadingText?: string;
  };

function Button({
  className,
  variant = "default",
  size = "default",
  full = false,
  asChild = false,
  loading = false,
  loadingText,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";

  // Con asChild delegamos el contenido tal cual: Slot exige un único hijo.
  if (asChild) {
    return (
      <Comp
        data-slot="button"
        data-variant={variant}
        data-size={size}
        className={cn(buttonVariants({ variant, size, full, className }))}
        {...props}
      >
        {children}
      </Comp>
    );
  }

  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-loading={loading || undefined}
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size, full, className }))}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 className="animate-spin" aria-hidden />
          <span>{loadingText ?? children}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

export { Button, buttonVariants };
export type { ButtonProps };
