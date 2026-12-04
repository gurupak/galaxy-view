import Link from "next/link";
import { ArrowRight, Sparkles, Lock, Check, Orbit, Telescope, Rocket, Atom } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SiteHeader } from "@/components/site-header";
import { SplashBackdrop } from "@/components/splash/splash-backdrop";

const LEVELS = [
  { n: "01", name: "Stargazer", tag: "Beginner", icon: Telescope, blurb: "Earth and the Moon, the Sun, the eight planets and the night sky. No maths needed.", slug: "stargazer" },
  { n: "02", name: "Explorer", tag: "Intermediate", icon: Orbit, blurb: "Gravity and orbits, moons and rings, space missions, and what light tells us.", slug: "explorer" },
  { n: "03", name: "Navigator", tag: "Upper intermediate", icon: Rocket, blurb: "The lives of stars, black holes, exoplanets and our home galaxy, the Milky Way.", slug: "navigator" },
  { n: "04", name: "Astrophysicist", tag: "Advanced", icon: Atom, blurb: "Galaxies, relativity, the expanding universe and real data, with some algebra.", slug: "astrophysicist" },
];

const ACCESS: [string, string, string][] = [
  ["Solar system explorer", "Full controls", "Full controls"],
  ["Object details", "Name + 3 facts", "Full fact sheet, sources, live data"],
  ["Beyond the solar system", "Short teaser", "Milky Way, galaxies, universe"],
  ["Nova, the AI teacher", "Recorded demo", "Live chat that flies the camera"],
  ["Courses", "First lesson", "All 4 levels, quizzes, badges"],
  ["Progress", "This browser only", "Saved across devices"],
];

function Corner({ className }: { className: string }) {
  return <span className={`pointer-events-none absolute size-5 border-primary/50 ${className}`} />;
}

export default function SplashPage() {
  return (
    <div className="h-dvh overflow-y-auto overflow-x-hidden bg-[#030407] [scrollbar-width:thin]">
      {/* ---------- hero ---------- */}
      <section className="relative h-dvh min-h-[640px] w-full overflow-hidden">
        <SplashBackdrop />
        {/* legibility gradients */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/25 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-[#030407] to-transparent" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,.6)_1px,transparent_1px)] [background-size:100%_4px]" />

        <div className="relative z-10 flex h-full flex-col">
          <SiteHeader />
          <div className="flex flex-1 items-center px-4 sm:px-8 lg:px-16">
            <div className="max-w-2xl">
              <p className="mb-5 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.35em] text-primary/90">
                <span className="h-px w-8 bg-primary/70" />
                Mission 001 · Sol system
              </p>
              <h1 className="text-4xl font-light leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl">
                Explore the universe,{" "}
                <span className="bg-gradient-to-r from-amber-200 via-orange-300 to-rose-300 bg-clip-text font-normal text-transparent">one orbit at a time.</span>
              </h1>
              <p className="mt-6 max-w-lg text-base text-white/65 sm:text-lg">
                Fly through a living 3D solar system, then out to the Milky Way and beyond, with Nova, an AI teacher that shows you the answer instead of just telling you.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="group h-12 rounded-full px-7 text-base shadow-[0_0_40px_-8px] shadow-primary/70">
                  <Link href="/explore">
                    Start exploring <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-12 rounded-full border-white/20 px-7 text-base">
                  <Link href="/sign-up">
                    <Sparkles /> Sign up to learn with Nova
                  </Link>
                </Button>
              </div>
            </div>
          </div>

          {/* HUD strip */}
          <div className="relative z-10 hidden grid-cols-4 gap-px border-t border-white/10 bg-white/5 backdrop-blur-sm md:grid">
            {[
              ["8", "planets to fly to"],
              ["4", "levels, Stargazer → Astrophysicist"],
              ["66", "lessons inside the 3D scene"],
              ["1", "AI teacher who moves the camera"],
            ].map(([v, l]) => (
              <div key={l} className="bg-[#030407]/60 px-8 py-5">
                <p className="font-mono text-2xl text-white">{v}</p>
                <p className="mt-1 text-xs uppercase tracking-widest text-white/45">{l}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Nova ---------- */}
      <section className="relative mx-auto grid max-w-6xl gap-10 px-4 py-24 sm:px-8 lg:grid-cols-2 lg:items-center">
        <div>
          <Badge variant="outline" className="border-primary/40 font-mono uppercase tracking-widest text-primary">Meet Nova</Badge>
          <h2 className="mt-4 text-3xl font-light tracking-tight text-white sm:text-4xl">A teacher that flies you to the answer.</h2>
          <p className="mt-4 text-white/60">
            Ask anything about space. Nova answers from trusted sources like NASA, ESA and JPL, cites them, and moves the camera while it explains: zooming to Jupiter&apos;s storm, speeding up time, or lining up an eclipse.
          </p>
          <p className="mt-4 text-sm text-white/40">Members only. Guests can watch the recorded demo.</p>
        </div>
        <div className="relative rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur">
          <Corner className="-left-px -top-px rounded-tl-2xl border-l border-t" />
          <Corner className="-bottom-px -right-px rounded-br-2xl border-b border-r" />
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">Recorded demo</p>
          <div className="mt-4 space-y-4 text-sm">
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-white/10 px-4 py-2.5 text-white/90">How big is Jupiter compared to Earth?</div>
            <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-primary/20 bg-primary/[0.07] px-4 py-3 text-white/80">
              <p className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-primary">
                <span className="size-1.5 animate-pulse rounded-full bg-primary" /> Nova · flying to Jupiter
              </p>
              About 11 Earths would fit across Jupiter&apos;s face, and roughly 1,300 Earths could fit inside it. Look at the bands: those are clouds of ammonia, racing around the planet.
              <p className="mt-2 text-[11px] text-white/40">Source: NASA Jupiter fact sheet</p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- course map ---------- */}
      <section id="courses" className="mx-auto max-w-6xl scroll-mt-8 px-4 pb-24 sm:px-8">
        <Badge variant="outline" className="border-primary/40 font-mono uppercase tracking-widest text-primary">Course map</Badge>
        <h2 className="mt-4 max-w-xl text-3xl font-light tracking-tight text-white sm:text-4xl">Four levels, from first look to real astrophysics.</h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LEVELS.map((l, i) => (
            <Link key={l.n} href={`/courses#${l.slug}`} className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/[0.02] p-5 transition-colors hover:border-primary/40 hover:bg-white/[0.04]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-white/35">LVL {l.n}</span>
                {i === 0 ? (
                  <Badge variant="secondary" className="text-[10px]">Preview free</Badge>
                ) : (
                  <Lock className="size-3.5 text-white/30" />
                )}
              </div>
              <l.icon className="mt-6 size-6 text-primary/90" />
              <h3 className="mt-3 text-lg font-medium text-white">{l.name}</h3>
              <p className="text-xs uppercase tracking-widest text-white/40">{l.tag}</p>
              <p className="mt-3 text-sm text-white/55">{l.blurb}</p>
              <span className="absolute inset-x-0 bottom-0 h-px scale-x-0 bg-gradient-to-r from-transparent via-primary to-transparent transition-transform group-hover:scale-x-100" />
            </Link>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/courses/earth-in-space">
              Try the first lesson free <ArrowRight />
            </Link>
          </Button>
          <Button asChild variant="outline" className="border-white/15">
            <Link href="/courses">See all 66 lessons</Link>
          </Button>
        </div>
      </section>

      {/* ---------- guest vs member ---------- */}
      <section className="mx-auto max-w-4xl px-4 pb-24 sm:px-8">
        <h2 className="text-center text-3xl font-light tracking-tight text-white sm:text-4xl">Free to look. Free to join.</h2>
        <p className="mt-3 text-center text-white/55">Explore as a guest, or sign up (free) to unlock Nova, every course and saved progress.</p>
        <div className="mt-10 overflow-hidden rounded-xl border border-white/10">
          <div className="grid grid-cols-[1.3fr_1fr_1fr] bg-white/[0.04] px-4 py-3 font-mono text-[11px] uppercase tracking-widest text-white/45 sm:px-6">
            <span />
            <span>Guest</span>
            <span className="text-primary">Member</span>
          </div>
          {ACCESS.map(([f, g, m]) => (
            <div key={f} className="grid grid-cols-[1.3fr_1fr_1fr] gap-2 border-t border-white/5 px-4 py-3.5 text-sm sm:px-6">
              <span className="text-white/85">{f}</span>
              <span className="text-white/45">{g}</span>
              <span className="flex items-start gap-1.5 text-white/80">
                <Check className="mt-0.5 size-3.5 shrink-0 text-primary" /> {m}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" className="h-12 rounded-full px-7">
            <Link href="/sign-up">
              <Sparkles /> Create a free account
            </Link>
          </Button>
          <Button asChild size="lg" variant="ghost" className="h-12 rounded-full px-7 text-white/70">
            <Link href="/explore">Keep exploring as a guest</Link>
          </Button>
        </div>
      </section>

      <footer className="border-t border-white/5 px-4 py-8 text-center font-mono text-[11px] uppercase tracking-[0.3em] text-white/30 sm:px-8">
        Galaxy View · Solar system → Milky Way → Universe
      </footer>
    </div>
  );
}
