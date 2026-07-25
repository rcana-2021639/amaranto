import { ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { AuroraBackdrop, GridBackdrop } from "@/components/brand/aurora-backdrop";
import { AmarantoWordmark } from "@/components/brand/amaranto-mark";
import { Reveal, Stagger, RevealItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { site } from "@/config/site";

export default function Home() {
  return (
    <main id="contenido" className="relative isolate">
      <AuroraBackdrop />
      <GridBackdrop />

      <section className="mx-auto flex min-h-[100svh] max-w-6xl flex-col items-center justify-center px-5 py-24 text-center">
        <Reveal preset="fade">
          <AmarantoWordmark className="mb-10" markClassName="size-9" />
        </Reveal>

        <Stagger className="flex flex-col items-center" stagger={0.09}>
          <RevealItem>
            <span className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface/60 px-4 py-1.5 text-xs font-medium text-ink-2 backdrop-blur">
              <Sparkles className="size-3.5 text-amethyst-soft" />
              Infraestructura de protección médica personal
            </span>
          </RevealItem>

          <RevealItem>
            <h1 className="mt-7 max-w-4xl text-balance font-display text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-6xl lg:text-7xl">
              <span className="text-gradient">Cuando no puedes recordar,</span>
              <br />
              <span className="font-serif font-normal text-ink-2 italic">
                explicar o hablar,
              </span>
              <br />
              <span className="text-gradient-brand">tu historial habla por ti.</span>
            </h1>
          </RevealItem>

          <RevealItem>
            <p className="mt-7 max-w-xl text-pretty text-base leading-relaxed text-ink-2 sm:text-lg">
              {site.description}
            </p>
          </RevealItem>

          <RevealItem>
            <div className="mt-10 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button size="lg" className="group">
                Crear mi historial
                <ArrowRight className="transition-transform duration-300 group-hover/button:translate-x-1" />
              </Button>
              <Button size="lg" variant="glass">
                <ShieldCheck />
                Ver cómo protege
              </Button>
            </div>
          </RevealItem>
        </Stagger>
      </section>
    </main>
  );
}
