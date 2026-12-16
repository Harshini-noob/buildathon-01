"use client";
import { useEffect, useMemo, useState } from "react";
import type { Result } from "@/lib/api";
import { IconCheck, IconCopy, IconDownload, IconExternalLink, IconFileText, IconPhone, IconShare } from "./Icons";

const PHONE_RE = /(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)/g;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s"'<>]+/gi;
const UPI_RE = /\b[a-z0-9._-]{2,}@[a-z][a-z0-9]{1,}\b/gi;

function suspects(r: Result) {
  const t = r.text || "";
  const uniq = (a: string[]) => Array.from(new Set(a.map((s) => s.trim()).filter(Boolean)));
  const links = uniq(t.match(URL_RE) || []);
  const upi = uniq([...r.payments.map((p) => p.pa), ...((t.replace(URL_RE, " ").match(UPI_RE)) || [])]);
  const phones = uniq((t.match(PHONE_RE) || []).map((p) => p.replace(/\D/g, "").slice(-10)));
  return { upi, phones, links };
}

function evidenceWords(r: Result) {
  return Array.from(new Set(r.flags.flatMap((f) => f.evidence.map((e) => e.text)).filter(Boolean))).slice(0, 5);
}

export function familyText(r: Result, origin: string) {
  const words = evidenceWords(r);
  return [
    `⚠️ Kavach check: ${r.headline.en} (${r.score}/100) – ${r.title.en}`,
    r.action.en,
    "",
    `⚠️ ${r.headline.hi} – ${r.title.hi}`,
    r.action.hi,
    "",
    r.text ? `Message: "${r.text.slice(0, 280)}${r.text.length > 280 ? "…" : ""}"` : "",
    words.length ? `Warning words: ${words.map((w) => `"${w}"`).join(", ")}` : "",
    "",
    "Please don't scan, pay or share any OTP/PIN. Call me first. · कुछ भी करने से पहले मुझे फ़ोन करें।",
    `Check any message free: ${origin}`,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}

export function ActNow({ r }: { r: Result }) {
  const [kit, setKit] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    const raf = requestAnimationFrame(() => setOrigin(window.location.origin));
    return () => cancelAnimationFrame(raf);
  }, []);
  if (r.band === "green") return null;
  const wa = `https://wa.me/?text=${encodeURIComponent(familyText(r, origin))}`;
  return (
    <section className="panel" aria-label="Recommended next actions">
      <div className="panel-head" style={{ marginBottom: 12 }}>
        <div>
          <h2>Recommended Actions · <span lang="hi" className="muted" style={{ fontWeight: 600 }}>अब क्या करें</span></h2>
          <p className="panel-head-sub">Act quickly if money was transferred or an OTP/PIN was shared.</p>
        </div>
      </div>
      <div className="act-grid">
        <a className="btn act-btn" href={wa} target="_blank" rel="noopener noreferrer">
          <span className="act-btn-top"><IconShare size={16} /> Warn family on WhatsApp</span>
          <span className="sub hi" lang="hi">परिवार को भेजें</span>
        </a>
        <a className="btn danger act-btn" href="tel:1930">
          <span className="act-btn-top"><IconPhone size={16} /> Lost money? Call 1930</span>
          <span className="sub hi" lang="hi">राष्ट्रीय साइबर हेल्पलाइन</span>
        </a>
        <button className="btn ghost act-btn" type="button" onClick={() => setKit((k) => !k)} aria-expanded={kit}>
          <span className="act-btn-top"><IconFileText size={16} /> {kit ? "Hide complaint kit" : "Prepare complaint"}</span>
          <span className="sub hi" lang="hi">शिकायत तैयार करें</span>
        </button>
      </div>
      {kit && <ComplaintKit r={r} />}
    </section>
  );
}

function ComplaintKit({ r }: { r: Result }) {
  const s = useMemo(() => suspects(r), [r]);
  const [lost, setLost] = useState("");
  const [utr, setUtr] = useState("");
  const [when, setWhen] = useState(() => new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }));
  const [copied, setCopied] = useState(false);

  const text = [
    "CYBER FRAUD COMPLAINT (prepared with Kavach)",
    `Date and time: ${when}`,
    `Type of fraud: ${r.title.en}`,
    `Amount lost: ${lost ? `Rs ${lost}` : "No money lost yet (reporting an attempt)"}`,
    utr ? `UPI transaction ref (UTR): ${utr}` : "",
    "",
    "Suspect details:",
    `- UPI IDs: ${s.upi.join(", ") || "none found"}`,
    `- Phone numbers: ${s.phones.join(", ") || "none found"}`,
    `- Links: ${s.links.join(", ") || "none found"}`,
    "",
    "Message received (exact text):",
    r.text || "(see attached screenshot)",
    "",
    `Warning signs found by Kavach (risk ${r.score}/100):`,
    ...r.flags.slice(0, 6).map((f) => `- ${f.en}${f.evidence[0]?.text ? `: "${f.evidence[0].text}"` : ""}`),
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {}
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "cyber-fraud-complaint.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="kit fade-in">
      <ol className="steps">
        <li><strong>Lost money? Call 1930 at once.</strong> The first hour is critical so banks can freeze funds in transit.</li>
        <li>Open <strong>cybercrime.gov.in</strong> → Report Cyber Crime → Financial Fraud, and paste the generated summary below.</li>
        <li>Contact your bank&apos;s official helpline and provide the 12-digit UTR number from your UPI app.</li>
      </ol>
      <div className="row" style={{ marginBottom: 10 }}>
        <div>
          <label htmlFor="lost">Amount lost (₹), if any</label>
          <div className="input-prefix">
            <span>₹</span>
            <input id="lost" type="text" inputMode="decimal" value={lost} onChange={(e) => setLost(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0" />
          </div>
        </div>
        <div>
          <label htmlFor="utr">UTR / UPI ref no.</label>
          <input id="utr" type="text" className="mono" inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value.replace(/[^\dA-Za-z]/g, "").slice(0, 22))} placeholder="12-digit reference" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="when">Incident date &amp; time</label>
        <input id="when" type="text" value={when} onChange={(e) => setWhen(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="ctext">Ready-to-paste complaint text</label>
        <textarea id="ctext" readOnly className="mono" value={text} style={{ minHeight: 200, fontSize: 13 }} />
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn navy" type="button" onClick={copy}>
          {copied ? <><IconCheck size={16} /> Copied</> : <><IconCopy size={16} /> Copy text</>}
        </button>
        <button className="btn ghost" type="button" onClick={download}>
          <IconDownload size={16} /> Download .txt
        </button>
        <a className="btn ghost" href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer">
          <IconExternalLink size={16} /> Open cybercrime.gov.in
        </a>
      </div>
      <p className="note" style={{ marginTop: 10 }}>Generated locally on your device. Nothing entered in this complaint kit is uploaded.</p>
    </div>
  );
}
