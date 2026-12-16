"use client";

export function ShieldVisual() {
  return (
    <div className="hero-radar" aria-hidden="true">
      <div className="radar-ring r1" />
      <div className="radar-ring r2" />
      <div className="radar-ring r3" />
      <div className="radar-sweep" />
      <span className="radar-blip b1" />
      <span className="radar-blip b2" />

      <div className="radar-orbit orbit-a">
        <span className="radar-node">
          <span className="radar-node-dot teal" />
          <span className="radar-node-lbl">Intent Firewall</span>
        </span>
      </div>
      <div className="radar-orbit orbit-b">
        <span className="radar-node">
          <span className="radar-node-dot blue" />
          <span className="radar-node-lbl">20 Scam Rules</span>
        </span>
      </div>
      <div className="radar-orbit orbit-c">
        <span className="radar-node">
          <span className="radar-node-dot amber" />
          <span className="radar-node-lbl">Handle Guard</span>
        </span>
      </div>

      <div className="radar-core">
        <div className="radar-core-pulse" />
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.2L4.2 5.3v5.9c0 5 3.3 9.4 7.8 10.7 4.5-1.3 7.8-5.7 7.8-10.7V5.3L12 2.2z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M8.6 12.1l2.3 2.3 4.6-4.8"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}
