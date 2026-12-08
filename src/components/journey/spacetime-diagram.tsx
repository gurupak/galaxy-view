"use client";

import { useEffect, useMemo, useRef } from "react";
import { worldline, type Trip } from "@/lib/journey/relativity";
import { frame } from "@/lib/journey/store";
import { nfmt } from "@/lib/journey/format";

/*
 * A Minkowski (spacetime) diagram of the trip, drawn in the home frame with the same scale on both
 * axes, so light travels at 45°. Home and the destination are vertical lines (they don't move); the
 * ship's worldline bends as it speeds up and slows down. Two lines through "now" explain the clocks:
 * - the ship's line of simultaneity (what "right now at home" means for the crew), tilted by β;
 * - the light ray reaching the ship from home (what the crew's telescope shows of Earth).
 */

const W = 300;
const H = 300;
const PAD = { l: 34, r: 14, t: 10, b: 30 };

export function SpacetimeDiagram({ trip, destName }: { trip: Trip; destName: string }) {
  const D = trip.plan.distanceLy;
  const T = trip.tTotal;
  // equal scale on both axes, fitted to the box
  const s = Math.min((W - PAD.l - PAD.r) / (D * 1.08), (H - PAD.t - PAD.b) / T);
  const X = (x: number) => PAD.l + x * s;
  const Y = (t: number) => H - PAD.b - t * s;
  const path = useMemo(() => {
    const pts = worldline(trip, 160);
    return pts.map(([x, t], i) => `${i ? "L" : "M"}${X(x).toFixed(1)},${Y(t).toFixed(1)}`).join("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip, s]);

  // year ticks on both clocks (only when there are few enough to read)
  const ticks = useMemo(() => {
    const step = niceStep(T);
    const home: number[] = [];
    for (let y = step; y < T; y += step) home.push(y);
    return { home, step };
  }, [T]);

  const now = useRef<SVGCircleElement>(null);
  const simul = useRef<SVGLineElement>(null);
  const ray = useRef<SVGLineElement>(null);
  const homeNow = useRef<SVGCircleElement>(null);
  const homeSeen = useRef<SVGCircleElement>(null);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const st = frame.state;
      const cx = X(st.x), cy = Y(st.t);
      now.current?.setAttribute("cx", String(cx));
      now.current?.setAttribute("cy", String(cy));
      // line of simultaneity: t − t0 = β (x − x0), drawn across the whole route
      const tAt = (x: number) => st.t + st.beta * (x - st.x);
      simul.current?.setAttribute("x1", String(X(0)));
      simul.current?.setAttribute("y1", String(Y(tAt(0))));
      simul.current?.setAttribute("x2", String(X(D)));
      simul.current?.setAttribute("y2", String(Y(tAt(D))));
      homeNow.current?.setAttribute("cy", String(Y(st.homeNow)));
      // light from home reaching the ship now left home at t − x
      ray.current?.setAttribute("x1", String(X(0)));
      ray.current?.setAttribute("y1", String(Y(st.homeSeen)));
      ray.current?.setAttribute("x2", String(cx));
      ray.current?.setAttribute("y2", String(cy));
      homeSeen.current?.setAttribute("cy", String(Y(Math.max(0, st.homeSeen))));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip, s]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Spacetime diagram of the trip">
      <defs>
        <clipPath id="st-clip">
          <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} />
        </clipPath>
      </defs>
      {/* axes */}
      <line x1={X(0)} y1={Y(0)} x2={W - PAD.r} y2={Y(0)} stroke="rgba(255,255,255,0.25)" />
      <text x={W - PAD.r} y={H - 4} textAnchor="end" className="fill-white/45 text-[9px]">distance from home ({compact(D, 2)} ly) →</text>
      <text x={10} y={PAD.t + 4} className="fill-white/45 text-[9px]" transform={`rotate(90 10 ${PAD.t + 4})`}>home time ↑</text>
      {ticks.home.map((y) => (
        <g key={y}>
          <line x1={X(0) - 3} x2={X(0)} y1={Y(y)} y2={Y(y)} stroke="rgba(125,211,252,0.6)" />
          <text x={X(0) - 5} y={Y(y) + 3} textAnchor="end" className="fill-sky-200/50 text-[8px]">{compact(y)}</text>
        </g>
      ))}
      <g clipPath="url(#st-clip)">
        {/* light cone from launch, for reference */}
        <line x1={X(0)} y1={Y(0)} x2={X(D * 1.08)} y2={Y(D * 1.08)} stroke="rgba(253,224,71,0.18)" strokeDasharray="2 3" />
        {/* home and destination worldlines */}
        <line x1={X(0)} y1={Y(0)} x2={X(0)} y2={PAD.t} stroke="rgb(125,211,252)" strokeWidth={2} />
        <line x1={X(D)} y1={Y(0)} x2={X(D)} y2={PAD.t} stroke="rgb(252,211,77)" strokeWidth={1.5} strokeDasharray="4 3" />
        {/* ship */}
        <path d={path} fill="none" stroke="rgb(103,232,249)" strokeWidth={2} />
        <line ref={simul} stroke="rgb(196,181,253)" strokeWidth={1.2} strokeDasharray="5 3" />
        <line ref={ray} stroke="rgb(253,224,71)" strokeWidth={1.2} strokeDasharray="1.5 2.5" />
        <circle ref={homeNow} cx={X(0)} r={3.5} fill="rgb(196,181,253)" />
        <circle ref={homeSeen} cx={X(0)} r={3} fill="rgb(253,224,71)" />
        <circle ref={now} r={4.5} fill="white" stroke="rgb(103,232,249)" strokeWidth={2} />
      </g>
      <text x={X(0)} y={Y(0) + 10} textAnchor="middle" className="fill-sky-200 text-[9px]">Home</text>
      <text x={Math.max(X(D), X(0) + 52)} y={Y(0) + 10} textAnchor="start" className="fill-amber-200 text-[9px]" dx={-4}>
        {destName}
      </text>
    </svg>
  );
}

/** 2, 1.5k, 2.5M: short labels for the axes */
function compact(n: number, d = 0) {
  if (n >= 1e6) return `${nfmt(n / 1e6, n % 1e6 === 0 ? 0 : 1)}M`;
  if (n >= 1e4) return `${nfmt(n / 1e3)}k`;
  return nfmt(n, n < 100 && n % 1 !== 0 ? d : 0);
}

function niceStep(T: number) {
  const raw = T / 8;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}
