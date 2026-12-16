"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeText, type Result } from "@/lib/api";
import { canListen, speak } from "@/lib/media";
import { Highlighted } from "@/components/Verdict";
import { ActNow } from "@/components/Act";
import {
  IconAlertTriangle,
  IconClock,
  IconKey,
  IconMic,
  IconMicOff,
  IconMonitor,
  IconPhoneCall,
  IconPlay,
  IconShieldAlert,
  IconShieldCheck,
} from "@/components/Icons";
import { Badge, ErrorAlert } from "@/components/ui";
import { RevealOnScroll } from "@/components/RevealOnScroll";

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

// A typical "bank officer" script, played line by line when the hall is too noisy for the mic.
const DEMO = [
  "Hello, namaste sir, main SBI head office se bol raha hoon.",
  "Aapke account mein KYC pending hai, aaj raat tak update nahi kiya toh account block ho jayega.",
  "Ghabraiye nahi sir, main aapki help karta hoon.",
  "Aap Play Store se AnyDesk app install kar lijiye.",
  "Ab aapke phone pe ek OTP aaya hoga, woh mujhe bata dijiye.",
];

const WARN_HI = "यह कॉल धोखा लगती है। तुरंत फ़ोन काट दीजिए। OTP या PIN कभी न बताएं।";

function formatElapsed(sec: number) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function CallGuard() {
  const [lang, setLang] = useState<"hi-IN" | "en-IN">("hi-IN");
  const [on, setOn] = useState(false);
  const [demo, setDemo] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [r, setR] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [micOk, setMicOk] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<SR | null>(null);
  const active = useRef(false);
  const warned = useRef(false);
  const lastSent = useRef("");
  const timers = useRef<number[]>([]);
  const statusRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setMicOk(canListen()));
    return () => {
      cancelAnimationFrame(raf);
      stopAll();
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => window.clearInterval(id);
  }, [on]);

  const transcript = (finalText + " " + interim).trim();

  // Re-check the conversation so far, about once a second while it grows.
  useEffect(() => {
    if (!transcript || transcript === lastSent.current) return;
    const id = window.setTimeout(async () => {
      lastSent.current = transcript;
      try {
        const res = await analyzeText({ text: transcript.slice(-1500), input_kind: "call_live" });
        setR(res);
        if (res.band === "red" && !warned.current) {
          warned.current = true;
          speak(WARN_HI, "hi-IN");
          statusRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
          analyzeText({ text: transcript.slice(-1500), input_kind: "call" }).catch(() => {});
        }
      } catch (e) {
        setErr((e as Error).message.includes("Failed to fetch") ? "Could not reach the server." : (e as Error).message);
      }
    }, 700);
    return () => window.clearTimeout(id);
  }, [transcript]);

  function reset() {
    setFinalText("");
    setInterim("");
    setR(null);
    setErr(null);
    setElapsed(0);
    warned.current = false;
    lastSent.current = "";
  }

  function stopAll() {
    active.current = false;
    rec.current?.stop();
    rec.current = null;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setOn(false);
    setDemo(false);
    setInterim("");
  }

  function startMic() {
    const w = window as unknown as Record<string, new () => SR>;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setErr("Live listening needs Chrome on Android or a desktop browser.");
      return;
    }
    reset();
    active.current = true;
    setOn(true);
    const begin = () => {
      const s = new Ctor();
      s.lang = lang;
      s.continuous = true;
      s.interimResults = true;
      s.onresult = (e) => {
        let fin = "", mid = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) fin += t + " ";
          else mid += t;
        }
        if (fin) setFinalText((p) => (p + " " + fin).trim());
        setInterim(mid);
      };
      s.onerror = (e) => {
        if (e.error === "not-allowed") {
          setErr("Microphone permission was denied.");
          stopAll();
        }
      };
      // Browsers stop after a pause; keep listening until the user taps Stop.
      s.onend = () => {
        if (active.current) {
          try { begin(); } catch {}
        }
      };
      rec.current = s;
      s.start();
    };
    begin();
  }

  function startDemo() {
    reset();
    setDemo(true);
    setOn(true);
    active.current = true;
    DEMO.forEach((line, i) => {
      timers.current.push(
        window.setTimeout(() => {
          if (!active.current) return;
          setFinalText((p) => (p + " " + line).trim());
          if (i === DEMO.length - 1) {
            setOn(false);
            active.current = false;
          }
        }, 1200 + i * 2600),
      );
    });
  }

  const band = r?.band ?? "green";
  const red = band === "red";
  const flags = r?.flags ?? [];

  const hasOtpPin = flags.some((f) => f.id === "secret_ask" || f.category === "secret");
  const hasRemote = flags.some((f) => f.id === "remote_app" || f.category === "remote");
  const hasPressure = flags.some((f) =>
    ["threat_block", "threat_cut", "kyc", "urgency", "fake_authority", "impersonation"].includes(f.id) ||
    ["kyc", "utility", "impersonation", "urgency"].includes(f.category),
  );

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div className="page-header-main">
          <div className="eyebrow">
            <IconPhoneCall size={14} />
            <span>Real-time Voice Screening</span>
          </div>
          <h1>
            Live Call Guard
            <span lang="hi" className="h1-hi hi">कॉल पर कोई बैंक वाला बनकर बात कर रहा है?</span>
          </h1>
          <p className="lead">
            Put a suspicious call on speaker and tap Listen. Kavach screens the transcript continuously and warns you immediately if the caller asks for an OTP, PIN, or screen-sharing app.
          </p>
        </div>

        {(on || transcript) && (
          <div className="live-indicator" aria-live="polite">
            <span className={`live-dot${on ? " pulse" : " paused"}`} style={{ background: red ? "var(--red-solid)" : undefined }} aria-hidden="true" />
            <span className="tnum">
              {on ? (demo ? "Sample call" : "Listening") : "Stopped"} · {formatElapsed(elapsed)}
            </span>
          </div>
        )}
      </div>

      {/* Control Panel */}
      <section className="panel rise-in stagger-1">
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 220px", maxWidth: 320 }}>
            <label htmlFor="cl">Caller language</label>
            <select id="cl" value={lang} onChange={(e) => setLang(e.target.value as "hi-IN" | "en-IN")} disabled={on}>
              <option value="hi-IN">Hindi / Hinglish</option>
              <option value="en-IN">English</option>
            </select>
          </div>
          <div className="row-tight" style={{ flex: "2 1 300px" }}>
            {!on ? (
              <>
                <button type="button" className="btn navy" onClick={startMic} disabled={!micOk} style={{ flex: "1 1 180px" }}>
                  <IconMic size={16} /> Listen · <span lang="hi">सुनें</span>
                </button>
                <button type="button" className="btn ghost" onClick={startDemo} style={{ flex: "1 1 190px" }}>
                  <IconPlay size={15} /> Play sample scam call
                </button>
              </>
            ) : (
              <button type="button" className="btn danger" onClick={stopAll} style={{ flex: "1 1 220px" }}>
                <IconMicOff size={16} /> Stop {demo ? "sample call" : "listening"}
              </button>
            )}
          </div>
        </div>
        {!micOk && (
          <p className="note" style={{ marginTop: 10 }}>
            Browser speech recognition is unavailable here. Use Chrome on Android/desktop, or test with the sample scam call.
          </p>
        )}
        {err && <div style={{ marginTop: 12 }}><ErrorAlert message={err} /></div>}
      </section>

      {/* Live Critical Watchlist */}
      <div className="signal-grid" aria-label="Critical call threat triggers">
        <div className={`signal-card rise-in stagger-2${hasOtpPin ? " triggered" : ""}`}>
          <span className="signal-card-icon"><IconKey size={17} /></span>
          <div>
            <div className="signal-card-title">OTP / PIN / CVV Request</div>
            <div className="signal-card-state">{hasOtpPin ? "DETECTED — Do not share" : "Monitoring"}</div>
          </div>
        </div>
        <div className={`signal-card rise-in stagger-3${hasRemote ? " triggered" : ""}`}>
          <span className="signal-card-icon"><IconMonitor size={17} /></span>
          <div>
            <div className="signal-card-title">Remote-Access App</div>
            <div className="signal-card-state">{hasRemote ? "DETECTED — Do not install" : "Monitoring"}</div>
          </div>
        </div>
        <div className={`signal-card rise-in stagger-4${hasPressure ? " triggered" : ""}`}>
          <span className="signal-card-icon"><IconAlertTriangle size={17} /></span>
          <div>
            <div className="signal-card-title">Account Threat / KYC Pressure</div>
            <div className="signal-card-state">{hasPressure ? "DETECTED — Stay calm" : "Monitoring"}</div>
          </div>
        </div>
      </div>

      {/* Live Verdict & Transcript */}
      {(transcript || on) && (
        <section ref={statusRef} aria-live="assertive" className="stack-md fade-in" style={{ scrollMarginTop: 80 }}>
          <div className={`call-status-card ${band}${red ? " alarm" : ""}`}>
            <div className="row-tight" style={{ justifyContent: "center", gap: 8 }}>
              <Badge tone={red ? "red" : band === "amber" ? "amber" : "green"}>
                {on && (
                  <span className="eq-bars active" aria-hidden="true">
                    <i /><i /><i /><i />
                  </span>
                )}
                {red ? "Critical Call Alert" : band === "amber" ? "Suspicious Call" : on ? "Listening Actively" : "No Risk Detected"}
              </Badge>
              {r && (
                <Badge tone="navy" className="tnum">Risk {r.score}/100</Badge>
              )}
            </div>

            {red ? (
              <>
                <div className="call-big">HANG UP NOW</div>
                <div className="call-big-hi hi" lang="hi">फ़ोन काट दें</div>
                <p className="call-why">
                  {r?.title.en}. Banks never ask for OTP, PIN, or app installs on a call.
                  <span className="hi" lang="hi" style={{ display: "block", marginTop: 4, fontWeight: 500, color: "var(--quiet)" }}>
                    {r?.title.hi}। बैंक कभी कॉल पर OTP, PIN या ऐप नहीं माँगता।
                  </span>
                </p>
              </>
            ) : (
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: "clamp(24px, 4vw, 32px)", fontWeight: 800, color: "var(--ink)" }}>
                  {band === "amber" ? "Be careful — do not share secrets" : on ? "Monitoring caller speech…" : "Nothing risky detected"}
                </div>
                <div className="hi" lang="hi" style={{ fontSize: 18, fontWeight: 600, color: "var(--quiet)", marginTop: 4 }}>
                  {band === "amber" ? "सावधान रहें, कुछ भी न बताएं" : on ? "सुन रहे हैं…" : "कुछ खतरनाक नहीं मिला"}
                </div>
              </div>
            )}

            {r && (
              <div className="note tnum" style={{ marginTop: 14, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <IconClock size={13} />
                Last check completed in {r.timings_ms.server ?? r.timings_ms.total} ms
              </div>
            )}
          </div>

          <div className="grid2">
            {/* Live Transcript */}
            <section className="panel">
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <h2>Live Transcript {demo ? "(Sample Call)" : ""}</h2>
                  <p className="panel-head-sub">Matched danger phrases are highlighted inline.</p>
                </div>
                {on && <Badge tone="teal">Streaming</Badge>}
              </div>
              {r && r.text === transcript.slice(-1500) ? (
                <Highlighted text={r.text} flags={flags} />
              ) : (
                <div className="transcript-box">
                  {finalText && <span>{finalText} </span>}
                  {interim && <span style={{ color: "var(--quiet)", fontStyle: "italic" }}>{interim}</span>}
                  {!transcript && <span className="muted">Waiting for speech…</span>}
                </div>
              )}
            </section>

            {/* Detected Phrases */}
            <section className="panel">
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <h2>Detected Warnings ({flags.length})</h2>
                  <p className="panel-head-sub">Exact rules triggered during the call.</p>
                </div>
              </div>
              {flags.length === 0 ? (
                <div className="panel-inset" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <IconShieldCheck size={18} style={{ color: "var(--green)", flexShrink: 0 }} />
                  <span className="muted" style={{ margin: 0 }}>No dangerous phrases detected yet. Keep listening.</span>
                </div>
              ) : (
                <ul className="flags" style={{ marginTop: 0 }}>
                  {flags.map((f) => (
                    <li className="flag" key={f.id}>
                      <div className="flag-top">
                        <div className="flag-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <IconShieldAlert size={15} style={{ color: f.floor ? "var(--red)" : "var(--amber)", flexShrink: 0 }} />
                          <span>{f.en}</span>
                        </div>
                        {(f.floor ?? 0) >= 70 && <Badge tone="red">Critical</Badge>}
                      </div>
                      <div className="hi" lang="hi">{f.hi}</div>
                      {f.evidence[0]?.text && <span className="quote">&ldquo;{f.evidence[0].text}&rdquo;</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {red && !on && r && <ActNow r={r} />}
        </section>
      )}

      <RevealOnScroll delay={60}>
      <p className="note">
        Speech recognition runs in your browser (Chrome uses Google&apos;s speech service). Kavach sends only the transcript text for analysis and does not record or store call audio.
      </p>
      </RevealOnScroll>
    </div>
  );
}
