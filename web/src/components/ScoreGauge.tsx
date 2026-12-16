"use client";
import { useEffect, useState } from "react";

const RADIUS = 46;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ScoreGauge({ score, band }: { score: number; band: "red" | "amber" | "green" }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      const id = requestAnimationFrame(() => setShown(clamped));
      return () => cancelAnimationFrame(id);
    }

    let raf = 0;
    const duration = 680;
    const startTime = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      // Ease-out cubic for restrained FinTech deceleration
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(Math.round(clamped * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clamped]);

  const dashOffset = CIRCUMFERENCE * (1 - shown / 100);
  const label = band === "red" ? "HIGH RISK" : band === "amber" ? "CAUTION" : "LOW RISK";

  return (
    <div className="gauge-wrap" role="img" aria-label={`Risk score ${clamped} out of 100, ${label}`}>
      <svg className="gauge-svg" viewBox="0 0 112 112" aria-hidden="true">
        <circle className="gauge-track" cx="56" cy="56" r={RADIUS} />
        <circle
          className="gauge-arc"
          cx="56"
          cy="56"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="gauge-center" aria-hidden="true">
        <span className="gauge-score">{shown}</span>
        <span className="gauge-sub">/ 100</span>
      </div>
    </div>
  );
}
