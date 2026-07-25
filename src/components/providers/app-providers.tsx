"use client";

import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/providers/theme-provider";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      disableTransitionOnChange
      themes={["dark", "light"]}
    >
      <TooltipProvider delayDuration={220} skipDelayDuration={400}>
        {children}
        <Toaster
          position="top-center"
          expand
          richColors={false}
          closeButton
          toastOptions={{
            classNames: {
              toast:
                "!bg-surface-2 !border-border-strong !text-foreground !rounded-2xl !shadow-[var(--shadow-float)] !font-sans",
              description: "!text-ink-3",
              actionButton: "!bg-primary !text-primary-foreground !rounded-lg",
              cancelButton: "!bg-surface-3 !text-ink-2 !rounded-lg",
            },
          }}
        />
      </TooltipProvider>
    </ThemeProvider>
  );
}
