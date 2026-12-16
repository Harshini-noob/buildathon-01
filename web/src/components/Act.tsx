"use client";
import { useMemo, useState } from "react";
import type { Result } from "@/lib/api";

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
  if (r.band === "green") return null;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const wa = `https://wa.me/?text=${encodeURIComponent(familyText(r, origin))}`;
  return (
    <section className="act" aria-label="What to do now">
      <h2>What to do now · <span lang="hi">अब क्या करें</span></h2>
      <div className="act-grid">
        <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">
          Warn family on WhatsApp
          <span className="sub" lang="hi">परिवार को भेजें</span>
        </a>
        <a className="btn navy" href="tel:1930">
          Lost money? Call 1930
          <span className="sub" lang="hi">साइबर हेल्पलाइन</span>
        </a>
        <button className="btn ghost" onClick={() => setKit((k) => !k)} aria-expanded={kit}>
          {kit ? "Hide complaint" : "Prepare police complaint"}
          <span className="sub" lang="hi">शिकायत तैयार करें</span>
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
    <div className="kit">
      <ol className="steps">
        <li><b>Lost money? Call 1930 at once.</b> The first hour matters most: the bank can freeze the money if you report fast.</li>
        <li>Open <b>cybercrime.gov.in</b> → Report Cyber Crime → Financial Fraud, and paste the text below.</li>
        <li>Call your bank&apos;s official number and give them the UTR number from your UPI app.</li>
      </ol>
      <div className="row">
        <div>
          <label htmlFor="lost">Amount lost (₹), if any</label>
          <input id="lost" inputMode="decimal" value={lost} onChange={(e) => setLost(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0" />
        </div>
        <div>
          <label htmlFor="utr">UTR / UPI ref no.</label>
          <input id="utr" inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value.replace(/[^\dA-Za-z]/g, "").slice(0, 22))} placeholder="12-digit number" />
        </div>
      </div>
      <label htmlFor="when">When did it happen?</label>
      <input id="when" value={when} onChange={(e) => setWhen(e.target.value)} />
      <label htmlFor="ctext">Complaint text</label>
      <textarea id="ctext" readOnly value={text} style={{ minHeight: 220, fontSize: 14 }} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn navy" onClick={copy}>{copied ? "Copied ✓" : "Copy text"}</button>
        <button className="btn ghost" onClick={download}>Download .txt</button>
        <a className="btn ghost" href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer">Open cybercrime.gov.in</a>
      </div>
      <p className="note">Nothing here is sent anywhere. The text stays on your phone until you paste it.</p>
    </div>
  );
}
