"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeImage, analyzeText, askAi, report, sendFeedback, type AiOut, type Result } from "@/lib/api";
import { canListen, decodeQr, listen, shrink, speak, toBase64 } from "@/lib/media";
import { Incident, Verdict, type SessionItem } from "@/components/Verdict";
import { InstallButton } from "@/components/InstallButton";
import { ShieldVisual } from "@/components/ShieldVisual";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import {
  IconAtSign,
  IconClipboard,
  IconFlag,
  IconImage,
  IconMessageSquare,
  IconMic,
  IconMicOff,
  IconQrCode,
  IconShieldAlert,
  IconShieldCheck,
  IconUpload,
  IconUsers,
  IconX,
  IconZap,
} from "@/components/Icons";
import { ErrorAlert, Skeleton, StatusAlert } from "@/components/ui";

type Tab = "text" | "screenshot" | "qr" | "upi";

const MAX_FILE_BYTES = 6 * 1024 * 1024;
const UPI_HINT_RE = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/;

const SCAM_TYPES = [
  "Fake refund / QR scam",
  "Fake collect request",
  "Fake electricity bill threat",
  "Fake KYC / bank update",
  "OTP / PIN theft",
  "Lottery / prize scam",
  "'Sent by mistake' scam",
  "Job / task scam",
  "Other",
];

const SAMPLES: {
  label: string;
  tab: Tab;
  tone: "risk" | "safe";
  text?: string;
  upi?: { upi_id: string; amount: string; note: string };
}[] = [
  {
    label: "Electricity SMS",
    tab: "text",
    tone: "risk",
    text: "Dear Consumer, your electricity power will be disconnected tonight at 9:30 PM because your previous month bill was not updated. Please immediately contact our electricity officer 9876543210. Thank you",
  },
  {
    label: "Refund message",
    tab: "text",
    tone: "risk",
    text: "Sir aapka ₹2000 refund pending hai. Refund receive karne ke liye niche diye QR ko scan karke UPI PIN daalo. Offer aaj raat tak hai.",
  },
  {
    label: "KYC collect request",
    tab: "upi",
    tone: "risk",
    upi: { upi_id: "sbi-kyc-update@ybl", amount: "4999", note: "KYC update refund" },
  },
  {
    label: "Real bank SMS",
    tab: "text",
    tone: "safe",
    text: "Rs.500.00 debited from A/c XX1234 on 16-12-26 to VPA swiggy@icici (UPI Ref 634912345678). Not you? Call 18002586161 - HDFC Bank",
  },
];

const TAB_ITEMS: { key: Tab; label: string; Icon: typeof IconMessageSquare }[] = [
  { key: "text", label: "Message", Icon: IconMessageSquare },
  { key: "screenshot", label: "Screenshot", Icon: IconImage },
  { key: "qr", label: "QR Code", Icon: IconQrCode },
  { key: "upi", label: "UPI Details", Icon: IconAtSign },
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
  const [activeSample, setActiveSample] = useState<string | null>(null);
  const stopListen = useRef<() => void>(() => {});
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const sharedRan = useRef(false);
  const lastImage = useRef<Blob | undefined>(undefined);
  const previewRef = useRef<string | null>(null);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        const s = sessionStorage.getItem("kavach-session");
        if (s) setSession(JSON.parse(s));
        setBig(localStorage.getItem("kavach-big") === "1");
      } catch {}
      setVoiceOk(canListen());
      setPasteOk(Boolean(navigator.clipboard?.readText));
    });
    return () => cancelAnimationFrame(raf);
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
  }, [say]);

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
    setErr(null);
    setAi(null);
    setBusy(true);
    setQrMs(null);
    const t0 = performance.now();
    try {
      if (mode === "text") {
        const tx = (override?.text ?? text).trim();
        if (!tx) throw new Error("Paste or type the SMS / WhatsApp message before checking.");
        await finish(await analyzeText({ text: tx, input_kind: "text" }), "Message", t0);
      } else if (mode === "screenshot" || mode === "qr") {
        const img = override?.file ?? file;
        if (!img) {
          throw new Error(
            mode === "qr"
              ? "Upload a photo of the QR code first."
              : "Upload a screenshot of the message or payment request first.",
          );
        }
        if (img.size > MAX_FILE_BYTES) {
          throw new Error("Image is larger than 6 MB. Please upload a smaller screenshot or crop it.");
        }
        const q = await decodeQr(img);
        setQrMs(q.ms);
        const small = await shrink(img);
        const label = q.data ? "QR / screenshot" : mode === "qr" ? "QR photo" : "Screenshot";
        await finish(await analyzeImage(small, q.data ? [q.data] : [], (override?.text ?? text).trim()), label, t0, small);
      } else {
        const u = override?.upi || upi;
        const cleanId = u.upi_id.trim();
        if (!cleanId) throw new Error("Enter the UPI ID (e.g. name@bank) that sent the request.");
        if (!cleanId.includes("@")) {
          throw new Error("A UPI ID must include '@', such as merchant@ybl or sbi-kyc@okaxis.");
        }
        await finish(
          await analyzeText({ upi: { ...u, upi_id: cleanId, kind: (u as typeof upi).kind || "collect" }, input_kind: "upi" }),
          `UPI ${cleanId}`,
          t0,
        );
      }
    } catch (e) {
      const m = (e as Error).message;
      setErr(m.includes("Failed to fetch") ? "Could not reach the Kavach API server. Check your connection and try again." : m);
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
        setTab("screenshot");
        setText(shared);
        run({ tab: "screenshot", text: shared, file: f });
      })();
      return;
    }
    if (shared) {
      sharedRan.current = true;
      window.history.replaceState(null, "", "/");
      requestAnimationFrame(() => {
        setTab("text");
        setText(shared);
        void run({ tab: "text", text: shared });
      });
    }
  }, [run]);

  const clearFile = () => {
    setFile(null);
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return null; });
    if (fileRef.current) fileRef.current.value = "";
  };

  const pick = (f: File | undefined | null, targetTab?: "screenshot" | "qr") => {
    if (!f) return;
    setErr(null);
    if (!f.type.startsWith("image/")) {
      setErr("Unsupported file format. Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      setErr("Image exceeds the 6 MB upload limit. Please compress or crop it first.");
      return;
    }
    setActiveSample(null);
    setFile(f);
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(f); });
    if (targetTab) setTab(targetTab);
    else if (tab !== "qr" && tab !== "screenshot") setTab("screenshot");
  };

  const mic = (lang: "hi-IN" | "en-IN") => {
    if (listening) { stopListen.current(); return; }
    setErr(null);
    setListening(true);
    const base = text ? text + " " : "";
    stopListen.current = listen(lang, (t) => setText(base + t), (e) => { setListening(false); if (e) setErr(e); });
  };

  const doReport = async (scamType: string, note: string) => {
    if (!reportFor) return;
    try {
      const res = await report(reportFor, scamType, note);
      setReportMsg(
        res.duplicate
          ? `You already reported ${res.identifier}. ${res.reporters} people have reported it.`
          : `Report recorded. ${res.identifier} now has ${res.reporters} report${res.reporters === 1 ? "" : "s"}.`,
      );
      setReportFor(null);
    } catch (e) { setErr((e as Error).message); }
  };

  const isImageTab = tab === "screenshot" || tab === "qr";
  const upiInvalid = Boolean(upi.upi_id.trim()) && !UPI_HINT_RE.test(upi.upi_id.trim());

  return (
    <div className={big ? "big-mode" : ""}>
      {/* Hero Positioning Header with Animated Radar */}
      <div className="hero-split rise-in">
        <div className="page-header-main">
          <div className="mobile-shield-badge" aria-hidden="true">
            <span className="mobile-shield-orb" />
            <span>Active Protection · Sub-second Engine</span>
          </div>
          <div className="eyebrow">
            <IconShieldCheck size={14} />
            <span>Kavach · Real-time UPI Fraud Defense</span>
          </div>
          <h1>
            Is this payment or message safe?
            <span lang="hi" className="h1-hi hi">क्या यह धोखा है?</span>
          </h1>
          <p className="lead">
            Inspect suspicious SMS, WhatsApp messages, screenshots, QR codes, or UPI collect requests before paying. Instant bilingual verdict with exact evidence.
          </p>
          <div className="trust-strip">
            <span className="trust-item"><IconZap size={14} /> Sub-second fast path</span>
            <span className="trust-item"><IconShieldAlert size={14} /> Intent Firewall (Money IN vs OUT)</span>
            <span className="trust-item"><IconUsers size={14} /> Community-reported handles</span>
          </div>
        </div>
        <ShieldVisual />
      </div>

      <InstallButton />

      {/* Main Two-Column Analyzer Workspace */}
      <div className="analyzer-grid">
        {/* Left: Input Workbench */}
        <section className="panel rise-in stagger-1" aria-label="Scam check input">
          <div className="tabs" role="tablist" aria-label="Input mode">
            {TAB_ITEMS.map(({ key, label, Icon }, idx) => (
              <button
                key={key}
                id={`tab-${key}`}
                type="button"
                role="tab"
                tabIndex={tab === key ? 0 : -1}
                aria-selected={tab === key}
                aria-controls="analyzer-panel"
                className="tab"
                onClick={() => { setTab(key); setErr(null); }}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % TAB_ITEMS.length;
                  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = TAB_ITEMS.length - 1;
                  if (nextIdx !== null) {
                    e.preventDefault();
                    const nextKey = TAB_ITEMS[nextIdx].key;
                    setTab(nextKey);
                    setErr(null);
                    document.getElementById(`tab-${nextKey}`)?.focus();
                  }
                }}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="samples">
            <div className="samples-label">
              <span>Demo scenarios (one tap)</span>
              <span className="hi" lang="hi" style={{ textTransform: "none", letterSpacing: 0 }}>उदाहरण चुनें</span>
            </div>
            <div className="samples-grid">
              {SAMPLES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className={`sample-chip${activeSample === s.label ? " active" : ""}`}
                  onClick={() => {
                    setActiveSample(s.label);
                    setTab(s.tab);
                    if (s.text) setText(s.text);
                    if (s.upi) setUpi({ ...s.upi, kind: "collect" });
                    run({ tab: s.tab, text: s.text, upi: s.upi ? { ...s.upi, kind: "collect" } : undefined });
                  }}
                >
                  <span className={`sample-dot ${s.tone}`} aria-hidden="true" />
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div id="analyzer-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {tab === "text" && (
              <div className="stack-sm">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="msg">
                    <span>SMS or WhatsApp message <span className="muted hi" lang="hi">(मैसेज यहाँ डालें)</span></span>
                    <span className="note tnum">{text.length}/5000</span>
                  </label>
                  <textarea
                    id="msg"
                    maxLength={5000}
                    value={text}
                    onChange={(e) => { setText(e.target.value); setActiveSample(null); if (err) setErr(null); }}
                    placeholder="Paste the suspicious SMS, WhatsApp text, or call note here..."
                  />
                </div>
                <div className="row-tight">
                  {pasteOk && (
                    <button
                      type="button"
                      className="btn small navy"
                      style={{ flex: "1 1 180px" }}
                      onClick={async () => {
                        try {
                          const t = (await navigator.clipboard.readText()).trim();
                          if (!t) {
                            setErr("Nothing copied yet. Copy the message from SMS or WhatsApp first.");
                            return;
                          }
                          setActiveSample(null);
                          setText(t);
                          run({ tab: "text", text: t });
                        } catch {
                          setErr("Clipboard access blocked. Long-press or press Ctrl+V inside the box above.");
                        }
                      }}
                    >
                      <IconClipboard size={15} /> Paste &amp; check · <span lang="hi">पेस्ट करें</span>
                    </button>
                  )}
                  {text && (
                    <button type="button" className="btn small ghost" onClick={() => { setText(""); setActiveSample(null); }}>
                      <IconX size={14} /> Clear
                    </button>
                  )}
                </div>
                {voiceOk && (
                  <div className="row voice-row">
                    <button
                      type="button"
                      className={`btn small ${listening ? "recording" : "subtle"}`}
                      onClick={() => mic("hi-IN")}
                      aria-pressed={listening}
                    >
                      {listening ? <><IconMicOff size={14} /> Stop listening</> : <><IconMic size={14} /> Speak in Hindi</>}
                    </button>
                    <button type="button" className="btn small subtle" onClick={() => mic("en-IN")} disabled={listening}>
                      <IconMic size={14} /> Speak in English
                    </button>
                  </div>
                )}
              </div>
            )}

            {isImageTab && (
              <div className="stack-sm">
                <div
                  className={`drop${over ? " over" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label={tab === "qr" ? "Upload QR code photo" : "Upload screenshot"}
                  onClick={() => fileRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                  onDragLeave={() => setOver(false)}
                  onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0], tab); }}
                >
                  <span className="drop-icon">
                    {tab === "qr" ? <IconQrCode size={22} /> : <IconUpload size={22} />}
                  </span>
                  <div className="drop-title">
                    {tab === "qr" ? "Upload a QR code photo" : "Upload a message or payment screenshot"}
                  </div>
                  <div className="drop-sub">
                    {tab === "qr"
                      ? "Drag & drop or click to choose. QR payload is decoded locally on your device using jsQR."
                      : "Drag & drop or click to choose (JPG, PNG, WebP · max 6 MB). Text and any QR inside are checked together."}
                  </div>
                  {preview && file && (
                    <div className="preview-wrap" onClick={(e) => e.stopPropagation()}>
                      {/* Local blob object-URL preview (not eligible for next/image optimization) */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={preview} alt="Uploaded image preview" className="preview" />
                      <div className="file-meta">
                        <span style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {file.name}
                        </span>
                        <span className="tnum">{(file.size / 1024).toFixed(0)} KB</span>
                        <button
                          type="button"
                          aria-label="Remove uploaded image"
                          onClick={clearFile}
                          style={{ border: 0, background: "transparent", cursor: "pointer", padding: 2, color: "var(--red)", display: "inline-flex" }}
                        >
                          <IconX size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => pick(e.target.files?.[0], tab)}
                />
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="ctx">
                    <span>
                      {tab === "qr" ? "What did the sender tell you?" : "Extra context (optional)"}
                    </span>
                    <span className="note">Helps Intent Firewall</span>
                  </label>
                  <textarea
                    id="ctx"
                    style={{ minHeight: 82 }}
                    maxLength={5000}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={
                      tab === "qr"
                        ? "e.g. Scan this QR to receive your ₹2,000 refund"
                        : "Optional: paste what the caller or sender promised"
                    }
                  />
                </div>
              </div>
            )}

            {tab === "upi" && (
              <div className="stack-sm">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="vpa">UPI ID (VPA)</label>
                  <div className="input-with-icon">
                    <IconAtSign size={16} />
                    <input
                      id="vpa"
                      type="text"
                      className="mono"
                      value={upi.upi_id}
                      onChange={(e) => { setUpi({ ...upi, upi_id: e.target.value }); setActiveSample(null); if (err) setErr(null); }}
                      placeholder="merchant@ybl or name@okaxis"
                      autoCapitalize="none"
                      autoCorrect="off"
                    />
                  </div>
                  {upiInvalid && (
                    <div className="field-hint err">Expected format like name@bank (no spaces).</div>
                  )}
                </div>
                <div className="row">
                  <div style={{ flex: "0 1 150px" }}>
                    <label htmlFor="amt">Amount (₹)</label>
                    <div className="input-prefix">
                      <span>₹</span>
                      <input
                        id="amt"
                        type="text"
                        className="tnum"
                        inputMode="decimal"
                        value={upi.amount}
                        onChange={(e) => setUpi({ ...upi, amount: e.target.value.replace(/[^\d.,]/g, "") })}
                        placeholder="e.g. 4999"
                      />
                    </div>
                  </div>
                  <div style={{ flex: "1 1 240px" }}>
                    <label htmlFor="kind">Direction / type</label>
                    <select id="kind" value={upi.kind} onChange={(e) => setUpi({ ...upi, kind: e.target.value })}>
                      <option value="collect">They sent me a collect request</option>
                      <option value="pay">I am about to pay them</option>
                    </select>
                  </div>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="note">Note shown on request</label>
                  <input
                    id="note"
                    type="text"
                    value={upi.note}
                    onChange={(e) => setUpi({ ...upi, note: e.target.value })}
                    placeholder="e.g. KYC update refund, cashback claim"
                    maxLength={300}
                  />
                </div>
              </div>
            )}
          </div>

          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn primary-lg" onClick={() => run()} disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>Analyzing risk signals…</span>
                </>
              ) : (
                <>
                  <IconShieldCheck size={18} />
                  <span>Analyze now · <span lang="hi">जाँचें</span></span>
                </>
              )}
            </button>
          </div>

          <label className="toggle-row">
            <input
              type="checkbox"
              checked={big}
              onChange={(e) => {
                setBig(e.target.checked);
                try { localStorage.setItem("kavach-big", e.target.checked ? "1" : "0"); } catch {}
              }}
            />
            <span><strong>30-second mode:</strong> enlarged verdict card with automatic Hindi read-aloud</span>
          </label>

          {err && (
            <div style={{ marginTop: 12 }}>
              <ErrorAlert message={err} />
            </div>
          )}
        </section>

        {/* Right: Verdict / Loading / Capabilities */}
        <div ref={resultRef} className="analyzer-right" style={{ scrollMarginTop: 86 }}>
          {busy && (
            <section className="panel scan-card stack-md" aria-busy="true" aria-label="Analyzing">
              <div className="scan-beam" aria-hidden="true" />
              <div className="row-tight" style={{ gap: 14 }}>
                <Skeleton height={100} width={100} style={{ borderRadius: "50%", flex: "none" }} />
                <div className="stack-sm" style={{ flex: 1 }}>
                  <Skeleton height={22} width="45%" />
                  <Skeleton height={28} width="80%" />
                  <Skeleton height={16} width="65%" />
                </div>
              </div>
              <Skeleton height={54} />
              <Skeleton height={120} />
              <p className="note">Running deterministic rules, UPI handle checks, Intent Firewall, and community lookup…</p>
            </section>
          )}

          {!r && !busy && (
            <section className="panel rise-in stagger-2">
              <div className="panel-head" style={{ marginBottom: 6 }}>
                <div>
                  <h2>How Kavach inspects every check</h2>
                  <p className="panel-head-sub">Deterministic, explainable checks run in milliseconds before any AI second opinion.</p>
                </div>
              </div>
              <ul className="cap-list">
                <li className="cap-item rise-in stagger-2">
                  <span className="cap-icon"><IconShieldAlert size={17} /></span>
                  <div>
                    <div className="cap-title">Transaction Intent Firewall</div>
                    <div className="cap-desc">Flags contradictions when a message promises money IN (refund, cashback) while the QR or collect request sends money OUT.</div>
                  </div>
                </li>
                <li className="cap-item rise-in stagger-3">
                  <span className="cap-icon"><IconAtSign size={17} /></span>
                  <div>
                    <div className="cap-title">UPI Handle &amp; Brand Impersonation</div>
                    <div className="cap-desc">Detects fake bank keywords, digit-swap look-alikes, unusual PSP suffixes, and payee name mismatches.</div>
                  </div>
                </li>
                <li className="cap-item rise-in stagger-4">
                  <span className="cap-icon"><IconMessageSquare size={17} /></span>
                  <div>
                    <div className="cap-title">Evidence-Backed Scam Rules</div>
                    <div className="cap-desc">20 text and link rules in English, Hindi, and Hinglish. Every warning highlights the exact words that triggered it.</div>
                  </div>
                </li>
                <li className="cap-item rise-in stagger-5">
                  <span className="cap-icon"><IconUsers size={17} /></span>
                  <div>
                    <div className="cap-title">Community Threat Signals</div>
                    <div className="cap-desc">Cross-checks every extracted UPI ID and phone number against user-submitted scam reports.</div>
                  </div>
                </li>
              </ul>
            </section>
          )}

          {r && !busy && (
            <div className="stack-sm">
              <Verdict
                r={r}
                ai={ai}
                aiLoading={aiLoading}
                onAskAi={() => runAi(r, lastImage.current)}
                onSpeak={(l) => say(r, l)}
                onReport={(id) => { setReportFor(id); setReportMsg(null); }}
                onSafe={async () => {
                  try { await sendFeedback(r, "safe"); setFbSent(true); }
                  catch (e) { setErr((e as Error).message); }
                }}
                feedbackSent={fbSent}
              />
              {rtt !== null && (
                <p className="note tnum" style={{ paddingLeft: 4 }}>
                  Total wait {rtt} ms including network{qrMs !== null ? ` · QR decoded locally in ${qrMs} ms` : ""}.
                </p>
              )}
            </div>
          )}

          {reportFor && <ReportForm id={reportFor} onCancel={() => setReportFor(null)} onSubmit={doReport} />}
          {reportMsg && <div style={{ marginTop: 12 }}><StatusAlert tone="success" message={reportMsg} /></div>}
        </div>
      </div>

      <RevealOnScroll><Incident items={session} onClear={() => setSession([])} /></RevealOnScroll>
      <RevealOnScroll delay={60}><ManualReport onDone={setReportMsg} /></RevealOnScroll>
    </div>
  );
}

function ReportForm({ id, onCancel, onSubmit }: { id: string; onCancel: () => void; onSubmit: (t: string, n: string) => void }) {
  const [t, setT] = useState(SCAM_TYPES[0]);
  const [n, setN] = useState("");
  return (
    <section className="panel fade-in" style={{ marginTop: 14 }}>
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <div>
          <h2>Report <span className="mono">{id}</span></h2>
          <p className="panel-head-sub">Help protect others from this identifier.</p>
        </div>
      </div>
      <div className="field">
        <label htmlFor="rt">Type of scam</label>
        <select id="rt" value={t} onChange={(e) => setT(e.target.value)}>
          {SCAM_TYPES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="rn">What happened? (optional)</label>
        <input id="rn" type="text" value={n} onChange={(e) => setN(e.target.value)} maxLength={300} placeholder="Brief note for community context" />
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn danger" onClick={() => onSubmit(t, n)}>
          <IconFlag size={15} /> Submit report
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
      <p className="note" style={{ marginTop: 10 }}>
        Reports appear as &ldquo;reported by users&rdquo;, not bank verification. An identifier is community-flagged only after 3 distinct devices report it.
      </p>
    </section>
  );
}

function ManualReport({ onDone }: { onDone: (m: string) => void }) {
  const [id, setId] = useState("");
  const [t, setT] = useState(SCAM_TYPES[0]);
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  return (
    <section className="panel" style={{ marginTop: 20 }}>
      <div className="panel-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: "4px 8px" }}>
            <IconFlag size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
            <span>Report a scam UPI ID or mobile number</span>
            <span lang="hi" className="muted hi" style={{ fontWeight: 500, whiteSpace: "nowrap" }}>· रिपोर्ट करें</span>
          </h2>
          <p className="panel-head-sub">Anonymous per-device submission. Rate-limited to protect community data quality.</p>
        </div>
      </div>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div style={{ flex: "2 1 240px" }}>
          <label htmlFor="mid">UPI ID or 10-digit mobile number</label>
          <input
            id="mid"
            type="text"
            className="mono"
            value={id}
            onChange={(e) => { setId(e.target.value); if (localErr) setLocalErr(null); }}
            placeholder="name@bank or 98xxxxxxxx"
            autoCapitalize="none"
          />
        </div>
        <div style={{ flex: "1.4 1 200px" }}>
          <label htmlFor="mt">Scam category</label>
          <select id="mt" value={t} onChange={(e) => setT(e.target.value)}>
            {SCAM_TYPES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <button
          type="button"
          className="btn navy"
          style={{ flex: "0 0 auto", minHeight: 44 }}
          disabled={busy || !id.trim()}
          onClick={async () => {
            setBusy(true);
            setLocalErr(null);
            try {
              const res = await report(id, t, "");
              onDone(
                res.duplicate
                  ? `You already reported ${res.identifier}.`
                  : `Reported ${res.identifier}. Total reports: ${res.reporters}.`,
              );
              setId("");
            } catch (e) {
              setLocalErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <><span className="spinner" aria-hidden="true" /> Sending…</> : <><IconFlag size={15} /> Send report</>}
        </button>
      </div>
      {localErr && <div style={{ marginTop: 10 }}><ErrorAlert message={localErr} /></div>}
    </section>
  );
}
