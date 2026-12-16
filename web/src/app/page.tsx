"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeImage, analyzeText, askAi, report, sendFeedback, type AiOut, type Result } from "@/lib/api";
import { canListen, decodeQr, listen, shrink, speak, toBase64 } from "@/lib/media";
import { Incident, Verdict, type SessionItem } from "@/components/Verdict";
import { InstallButton } from "@/components/InstallButton";

type Tab = "text" | "image" | "upi";
const SCAM_TYPES = ["Fake refund / QR scam", "Fake collect request", "Fake electricity bill threat", "Fake KYC / bank update",
  "OTP / PIN theft", "Lottery / prize scam", "'Sent by mistake' scam", "Job / task scam", "Other"];

const SAMPLES: { label: string; tab: Tab; text?: string; upi?: { upi_id: string; amount: string; note: string } }[] = [
  { label: "Electricity SMS", tab: "text", text: "Dear Consumer, your electricity power will be disconnected tonight at 9:30 PM because your previous month bill was not updated. Please immediately contact our electricity officer 9876543210. Thank you" },
  { label: "Refund message", tab: "text", text: "Sir aapka ₹2000 refund pending hai. Refund receive karne ke liye niche diye QR ko scan karke UPI PIN daalo. Offer aaj raat tak hai." },
  { label: "KYC collect request", tab: "upi", upi: { upi_id: "sbi-kyc-update@ybl", amount: "4999", note: "KYC update refund" } },
  { label: "Real bank SMS", tab: "text", text: "Rs.500.00 debited from A/c XX1234 on 16-12-26 to VPA swiggy@icici (UPI Ref 634912345678). Not you? Call 18002586161 - HDFC Bank" },
];

export default function CheckPage() {
  const [tab, setTab] = useState<Tab>("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [upi, setUpi] = useState({ upi_id: "", amount: "", note: "", kind: "collect" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [r, setR] = useState<Result | null>(null);
  const [rtt, setRtt] = useState<number | null>(null);
  const [qrMs, setQrMs] = useState<number | null>(null);
  const [ai, setAi] = useState<AiOut | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [big, setBig] = useState(false);
  const [listening, setListening] = useState(false);
  const [session, setSession] = useState<SessionItem[]>([]);
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [fbSent, setFbSent] = useState(false);
  const [over, setOver] = useState(false);
  const [voiceOk, setVoiceOk] = useState(false);
  const [pasteOk, setPasteOk] = useState(false);
  const stopListen = useRef<() => void>(() => {});
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const sharedRan = useRef(false);
  const lastImage = useRef<Blob | undefined>(undefined);

  useEffect(() => {
    try {
      const s = sessionStorage.getItem("kavach-session");
      if (s) setSession(JSON.parse(s));
      setBig(localStorage.getItem("kavach-big") === "1");
    } catch {}
    setVoiceOk(canListen());
    setPasteOk(Boolean(navigator.clipboard?.readText));
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem("kavach-session", JSON.stringify(session.slice(-8))); } catch {}
  }, [session]);

  const say = useCallback((res: Result, lang: "hi-IN" | "en-IN") => {
    const line = lang === "hi-IN"
      ? `${res.headline.hi}. ${res.band !== "green" ? res.title.hi + "." : ""} ${res.action.hi}`
      : `${res.headline.en}. ${res.band !== "green" ? res.title.en + "." : ""} ${res.action.en}`;
    speak(line, lang);
  }, []);

  const finish = useCallback(async (res: Result, label: string, t0: number, imageForAi?: Blob) => {
    setRtt(Math.round(performance.now() - t0));
    setR(res);
    setFbSent(false);
    setSession((s) => [...s, { at: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }), label, r: res }]);
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    if (localStorage.getItem("kavach-big") === "1") say(res, "hi-IN");
    lastImage.current = imageForAi;
    const needAi = res.band === "amber" || (res.ocr && res.ocr.low_confidence) || (res.band === "green" && res.text.length > 60);
    if (needAi && (res.text || imageForAi)) await runAi(res, imageForAi);
  }, [say]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runAi(res: Result, imageForAi?: Blob) {
    setAiLoading(true);
    try {
      const b64 = imageForAi && res.ocr?.low_confidence ? await toBase64(imageForAi) : undefined;
      setAi(await askAi(res.text, res.flags.map((f) => f.id), b64, "image/jpeg"));
    } catch (e) {
      setAi({ available: false, flags: [], note: (e as Error).message });
    } finally {
      setAiLoading(false);
    }
  }

  const run = useCallback(async (override?: { tab: Tab; text?: string; upi?: typeof upi; file?: File }) => {
    const mode = override?.tab || tab;
    setErr(null); setAi(null); setBusy(true); setQrMs(null);
    const t0 = performance.now();
    try {
      if (mode === "text") {
        const tx = (override?.text ?? text).trim();
        if (!tx) throw new Error("Paste or type the message first.");
        await finish(await analyzeText({ text: tx, input_kind: "text" }), "Message", t0);
      } else if (mode === "image") {
        const img = override?.file ?? file;
        if (!img) throw new Error("Choose a screenshot or QR photo first.");
        const q = await decodeQr(img);
        setQrMs(q.ms);
        const small = await shrink(img);
        await finish(await analyzeImage(small, q.data ? [q.data] : [], (override?.text ?? text).trim()), q.data ? "QR / screenshot" : "Screenshot", t0, small);
      } else {
        const u = override?.upi || upi;
        if (!u.upi_id.trim()) throw new Error("Enter the UPI ID that sent the request.");
        await finish(await analyzeText({ upi: { ...u, kind: (u as typeof upi).kind || "collect" }, input_kind: "upi" }), `UPI ${u.upi_id}`, t0);
      }
    } catch (e) {
      const m = (e as Error).message;
      setErr(m.includes("Failed to fetch") ? "Could not reach the server. Check your internet and try again." : m);
    } finally {
      setBusy(false);
    }
  }, [tab, text, file, upi, finish]);

  // Android share target: text arrives as ?text=...; a shared image is waiting in the "kavach-share" cache.
  useEffect(() => {
    if (sharedRan.current) return;
    const p = new URLSearchParams(window.location.search);
    const shared = [p.get("title"), p.get("text"), p.get("url")].filter(Boolean).join("\n").trim();
    if (p.get("image") === "1" && "caches" in window) {
      sharedRan.current = true;
      window.history.replaceState(null, "", "/");
      (async () => {
        const c = await caches.open("kavach-share");
        const res = await c.match("/shared-image");
        if (!res) return;
        const blob = await res.blob();
        await c.delete("/shared-image");
        const f = new File([blob], "shared-image", { type: blob.type || "image/jpeg" });
        setFile(f);
        setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(f); });
        setTab("image"); setText(shared);
        run({ tab: "image", text: shared, file: f });
      })();
      return;
    }
    if (shared) {
      sharedRan.current = true;
      setTab("text"); setText(shared);
      window.history.replaceState(null, "", "/");
      run({ tab: "text", text: shared });
    }
  }, [run]);

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setErr("Please choose an image file."); return; }
    setFile(f);
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(f); });
    setTab("image");
  };

  const mic = (lang: "hi-IN" | "en-IN") => {
    if (listening) { stopListen.current(); return; }
    setErr(null); setListening(true);
    const base = text ? text + " " : "";
    stopListen.current = listen(lang, (t) => setText(base + t), (e) => { setListening(false); if (e) setErr(e); });
  };

  const doReport = async (scamType: string, note: string) => {
    if (!reportFor) return;
    try {
      const res = await report(reportFor, scamType, note);
      setReportMsg(res.duplicate ? `You already reported ${res.identifier}. ${res.reporters} people have reported it.`
        : `Thank you. ${res.identifier} now has ${res.reporters} report${res.reporters === 1 ? "" : "s"}.`);
      setReportFor(null);
    } catch (e) { setReportMsg((e as Error).message); }
  };

  return (
    <div className={big ? "big-mode" : ""}>
      <h1>Is this a scam? <span lang="hi" className="h1-hi">क्या यह धोखा है?</span></h1>
      <p className="lead">Paste a message, upload a QR or screenshot, or type the UPI ID that is asking for money. Answer in under a second.</p>
      <InstallButton />

      <div className="grid2">
        <section className="panel" aria-label="What to check">
          <div className="tabs" role="tablist">
            {([["text", "Message"], ["image", "QR or screenshot"], ["upi", "UPI ID / request"]] as [Tab, string][]).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className="tab" onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>

          <div className="examples">
            <div className="muted">Try an example (one tap):</div>
            <div className="row" style={{ marginTop: 6 }}>
              {SAMPLES.map((s) => (
                <button key={s.label} className="btn small ghost" onClick={() => {
                  setTab(s.tab);
                  if (s.text) setText(s.text);
                  if (s.upi) setUpi({ ...s.upi, kind: "collect" });
                  run({ tab: s.tab, text: s.text, upi: s.upi ? { ...s.upi, kind: "collect" } : undefined });
                }}>{s.label}</button>
              ))}
            </div>
          </div>

          {tab === "text" && (
            <>
              <label htmlFor="msg">SMS or WhatsApp message <span className="muted" lang="hi">(मैसेज यहाँ डालें)</span></label>
              <textarea id="msg" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the message here" />
              {pasteOk && (
                <button className="btn navy" style={{ marginTop: 8, width: "100%" }} onClick={async () => {
                  try {
                    const t = (await navigator.clipboard.readText()).trim();
                    if (!t) { setErr("Nothing copied yet. In WhatsApp, long-press the message and tap Copy."); return; }
                    setText(t); run({ tab: "text", text: t });
                  } catch { setErr("Allow paste, or long-press the box above and tap Paste."); }
                }}>📋 Paste copied message &amp; check · <span lang="hi">पेस्ट करके जाँचें</span></button>
              )}
              {voiceOk && (
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn small ghost" onClick={() => mic("hi-IN")} aria-pressed={listening}>
                    {listening ? "Stop listening" : "Speak in Hindi"}
                  </button>
                  <button className="btn small ghost" onClick={() => mic("en-IN")} disabled={listening}>Speak in English</button>
                </div>
              )}
            </>
          )}

          {tab === "image" && (
            <>
              <div
                className={`drop${over ? " over" : ""}`} role="button" tabIndex={0}
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}
              >
                <b>Choose a photo</b> of the QR code or a screenshot of the message or payment request
                <div className="muted">or drop it here · QR codes are read on your phone</div>
                {preview && <img src={preview} alt="Your upload" className="preview" />}
              </div>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
              <label htmlFor="ctx">What did they tell you? (optional)</label>
              <textarea id="ctx" style={{ minHeight: 80 }} value={text} onChange={(e) => setText(e.target.value)}
                placeholder="For example: scan this QR to get your refund" />
            </>
          )}

          {tab === "upi" && (
            <>
              <label htmlFor="vpa">UPI ID</label>
              <input id="vpa" value={upi.upi_id} onChange={(e) => setUpi({ ...upi, upi_id: e.target.value })} placeholder="name@bank" autoCapitalize="none" />
              <div className="row">
                <div>
                  <label htmlFor="amt">Amount (₹)</label>
                  <input id="amt" inputMode="decimal" value={upi.amount} onChange={(e) => setUpi({ ...upi, amount: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="kind">What is it?</label>
                  <select id="kind" value={upi.kind} onChange={(e) => setUpi({ ...upi, kind: e.target.value })}>
                    <option value="collect">They sent me a request</option>
                    <option value="pay">I am about to pay them</option>
                  </select>
                </div>
              </div>
              <label htmlFor="note">Note on the request</label>
              <input id="note" value={upi.note} onChange={(e) => setUpi({ ...upi, note: e.target.value })} placeholder="For example: refund, KYC update" />
            </>
          )}

          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => run()} disabled={busy}>{busy ? "Checking…" : "Check now · जाँचें"}</button>
          </div>
          <label className="row" style={{ fontWeight: 500, marginTop: 12, gap: 8 }}>
            <input type="checkbox" style={{ width: 22, minHeight: 22, flex: "none" }} checked={big}
              onChange={(e) => { setBig(e.target.checked); try { localStorage.setItem("kavach-big", e.target.checked ? "1" : "0"); } catch {} }} />
            <span>30-second mode: big answer, read aloud in Hindi</span>
          </label>
          {err && <p className="err" role="alert">{err}</p>}

        </section>

        <div ref={resultRef} style={{ scrollMarginTop: 72 }}>
          {!r && !busy && (
            <section className="panel">
              <h2>What Kavach checks</h2>
              <ul>
                <li>Does the message promise money, while the QR or request takes money?</li>
                <li>Does the UPI ID pretend to be a bank or company?</li>
                <li>Urgency, threats, OTP or PIN requests, fake links</li>
                <li>Has anyone else reported this UPI ID or number?</li>
              </ul>
              <p className="muted">Every warning shows the exact words that caused it.</p>
            </section>
          )}
          {r && (
            <>
              <Verdict r={r} ai={ai} aiLoading={aiLoading} onAskAi={() => runAi(r, lastImage.current)} onSpeak={(l) => say(r, l)}
                onReport={(id) => { setReportFor(id); setReportMsg(null); }}
                onSafe={async () => { try { await sendFeedback(r, "safe"); setFbSent(true); } catch (e) { setErr((e as Error).message); } }}
                feedbackSent={fbSent} />
              <p className="note">
                Total wait {rtt} ms including the network{qrMs !== null ? ` · QR read on your phone in ${qrMs} ms` : ""}.
              </p>
            </>
          )}
          {reportFor && <ReportForm id={reportFor} onCancel={() => setReportFor(null)} onSubmit={doReport} />}
          {reportMsg && <p className="panel" role="status">{reportMsg}</p>}
        </div>
      </div>

      <Incident items={session} onClear={() => setSession([])} />
      <ManualReport onDone={setReportMsg} />
    </div>
  );
}

function ReportForm({ id, onCancel, onSubmit }: { id: string; onCancel: () => void; onSubmit: (t: string, n: string) => void }) {
  const [t, setT] = useState(SCAM_TYPES[0]);
  const [n, setN] = useState("");
  return (
    <section className="panel" style={{ marginTop: 14 }}>
      <h2>Report {id}</h2>
      <label htmlFor="rt">Type of scam</label>
      <select id="rt" value={t} onChange={(e) => setT(e.target.value)}>{SCAM_TYPES.map((s) => <option key={s}>{s}</option>)}</select>
      <label htmlFor="rn">What happened? (optional)</label>
      <input id="rn" value={n} onChange={(e) => setN(e.target.value)} maxLength={300} />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={() => onSubmit(t, n)}>Send report</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
      <p className="note">Reports are shown as &ldquo;reported by users&rdquo;, not as proof. A UPI ID is marked as flagged only after 3 different people report it.</p>
    </section>
  );
}

function ManualReport({ onDone }: { onDone: (m: string) => void }) {
  const [id, setId] = useState("");
  const [t, setT] = useState(SCAM_TYPES[0]);
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel" style={{ marginTop: 18 }}>
      <h2>Report a scam UPI ID or number · <span lang="hi">रिपोर्ट करें</span></h2>
      <div className="row">
        <div style={{ flex: "2 1 220px" }}>
          <label htmlFor="mid">UPI ID or mobile number</label>
          <input id="mid" value={id} onChange={(e) => setId(e.target.value)} placeholder="name@bank or 98xxxxxxxx" autoCapitalize="none" />
        </div>
        <div>
          <label htmlFor="mt">Type</label>
          <select id="mt" value={t} onChange={(e) => setT(e.target.value)}>{SCAM_TYPES.map((s) => <option key={s}>{s}</option>)}</select>
        </div>
      </div>
      <button className="btn navy" style={{ marginTop: 12 }} disabled={busy || !id.trim()} onClick={async () => {
        setBusy(true);
        try {
          const res = await report(id, t, "");
          onDone(res.duplicate ? `You already reported ${res.identifier}.` : `Reported ${res.identifier}. Total reports: ${res.reporters}.`);
          setId("");
        } catch (e) { onDone((e as Error).message); } finally { setBusy(false); }
      }}>Send report</button>
    </section>
  );
}
