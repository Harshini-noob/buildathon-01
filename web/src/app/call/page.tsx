"use client";
import { useEffect, useRef, useState } from "react";
import { analyzeText, type Result } from "@/lib/api";
import { canListen, speak } from "@/lib/media";
import { Highlighted } from "@/components/Verdict";
import { ActNow } from "@/components/Act";

type SR = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void;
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

export default function CallGuard() {
  const [lang, setLang] = useState<"hi-IN" | "en-IN">("hi-IN");
  const [on, setOn] = useState(false);
  const [demo, setDemo] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [r, setR] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [micOk, setMicOk] = useState(false);
  const rec = useRef<SR | null>(null);
  const active = useRef(false);
  const warned = useRef(false);
  const lastSent = useRef("");
  const timers = useRef<number[]>([]);
  const statusRef = useRef<HTMLElement>(null);

  useEffect(() => { setMicOk(canListen()); return () => stopAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    setFinalText(""); setInterim(""); setR(null); setErr(null);
    warned.current = false; lastSent.current = "";
  }

  function stopAll() {
    active.current = false;
    rec.current?.stop();
    rec.current = null;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setOn(false); setDemo(false); setInterim("");
  }

  function startMic() {
    const w = window as unknown as Record<string, new () => SR>;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setErr("Live listening needs Chrome on Android or a desktop browser."); return; }
    reset();
    active.current = true;
    setOn(true);
    const begin = () => {
      const s = new Ctor();
      s.lang = lang; s.continuous = true; s.interimResults = true;
      s.onresult = (e) => {
        let fin = "", mid = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) fin += t + " "; else mid += t;
        }
        if (fin) setFinalText((p) => (p + " " + fin).trim());
        setInterim(mid);
      };
      s.onerror = (e) => {
        if (e.error === "not-allowed") { setErr("Microphone permission was denied."); stopAll(); }
      };
      // Browsers stop after a pause; keep listening until the user taps Stop.
      s.onend = () => { if (active.current) { try { begin(); } catch {} } };
      rec.current = s;
      s.start();
    };
    begin();
  }

  function startDemo() {
    reset();
    setDemo(true); setOn(true); active.current = true;
    DEMO.forEach((line, i) => {
      timers.current.push(window.setTimeout(() => {
        if (!active.current) return;
        setFinalText((p) => (p + " " + line).trim());
        if (i === DEMO.length - 1) { setOn(false); active.current = false; }
      }, 1200 + i * 2600));
    });
  }

  const band = r?.band ?? "green";
  const red = band === "red";
  const flags = r?.flags ?? [];

  return (
    <div>
      <h1>Call guard <span lang="hi" className="h1-hi">कॉल पर कोई बैंक वाला बनकर बात कर रहा है?</span></h1>
      <p className="lead">
        Put the call on speaker and tap <b>Listen</b>. Kavach checks the conversation every second and tells you to hang up
        the moment the caller asks for an OTP, PIN, a remote app, or a payment.
      </p>

      <section className="panel">
        <div className="row">
          <div>
            <label htmlFor="cl">Caller speaks</label>
            <select id="cl" value={lang} onChange={(e) => setLang(e.target.value as "hi-IN" | "en-IN")} disabled={on}>
              <option value="hi-IN">Hindi / Hinglish</option>
              <option value="en-IN">English</option>
            </select>
          </div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {!on ? (
            <>
              <button className="btn" onClick={startMic} disabled={!micOk}>🎙 Listen · <span lang="hi">सुनें</span></button>
              <button className="btn ghost" onClick={startDemo}>Play a sample scam call</button>
            </>
          ) : (
            <button className="btn navy" onClick={stopAll}>Stop{demo ? " demo" : " listening"}</button>
          )}
        </div>
        {!micOk && <p className="note">This browser cannot listen. Use Chrome on Android, or try the sample call.</p>}
        {err && <p className="err" role="alert">{err}</p>}
      </section>

      {(transcript || on) && (
        <section ref={statusRef} aria-live="assertive" style={{ marginTop: 14, scrollMarginTop: 72 }}>
          <div className={`verdict ${band} call-status${red ? " alarm" : ""}`}>
            {red ? (
              <>
                <div className="call-big">HANG UP NOW</div>
                <div className="call-big-hi" lang="hi">फ़ोन काट दें</div>
                <p className="call-why">
                  {r?.title.en}. Banks never ask for OTP, PIN or app installs on a call.
                  <span className="hi" lang="hi"> {r?.title.hi}। बैंक कभी कॉल पर OTP, PIN या ऐप नहीं माँगता।</span>
                </p>
              </>
            ) : (
              <>
                <div className="v-head">{band === "amber" ? "Be careful" : on ? "Listening… nothing risky yet" : "Nothing risky found"}</div>
                <div className="v-head-hi" lang="hi">{band === "amber" ? "सावधान रहें, कुछ भी न बताएं" : on ? "सुन रहे हैं…" : "कुछ खतरनाक नहीं मिला"}</div>
              </>
            )}
            {r && <div className="timing">Risk {r.score}/100 · checked in {r.timings_ms.server ?? r.timings_ms.total} ms</div>}
          </div>

          {flags.length > 0 && (
            <ul className="flags" style={{ marginTop: 12 }}>
              {flags.map((f) => (
                <li className="flag" key={f.id}>
                  <b>{f.en}</b>
                  <div className="hi" lang="hi">{f.hi}</div>
                  {f.evidence[0]?.text && <span className="quote">&ldquo;{f.evidence[0].text}&rdquo;</span>}
                </li>
              ))}
            </ul>
          )}

          <h2 style={{ marginTop: 16 }}>What the caller said{demo ? " (sample call)" : ""}</h2>
          {r && r.text === transcript.slice(-1500) ? (
            <Highlighted text={r.text} flags={flags} />
          ) : (
            <div className="msg">{transcript || "…"}</div>
          )}
          {red && !on && r && <ActNow r={r} />}
        </section>
      )}

      <p className="note" style={{ marginTop: 18 }}>
        Speech is turned into text by your browser (Chrome uses Google&apos;s speech service). Kavach receives only the text,
        and does not store the conversation.
      </p>
    </div>
  );
}
