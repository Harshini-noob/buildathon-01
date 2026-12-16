"use client";
import { Fragment } from "react";
import type { AiOut, Flag, Result } from "@/lib/api";
import { ActNow } from "./Act";

const SOURCE_LABEL: Record<string, string> = {
  rule: "Rule", firewall: "Payment check", handle: "UPI ID check", community: "Community", ai: "AI, quote verified",
};

export function Highlighted({ text, flags }: { text: string; flags: Flag[] }) {
  const spans = flags
    .flatMap((f) => f.evidence.filter((e) => e.start >= 0 && e.end > e.start).map((e) => [e.start, e.end] as const))
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of spans) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  const parts: React.ReactNode[] = [];
  let pos = 0;
  merged.forEach(([s, e], i) => {
    if (s > pos) parts.push(<Fragment key={"t" + i}>{text.slice(pos, s)}</Fragment>);
    parts.push(<mark className="hl" key={"m" + i}>{text.slice(s, e)}</mark>);
    pos = e;
  });
  if (pos < text.length) parts.push(<Fragment key="end">{text.slice(pos)}</Fragment>);
  return <div className="msg" aria-label="Your message with warning words highlighted">{parts}</div>;
}

function FlagItem({ f }: { f: Flag }) {
  const ev = f.evidence.find((e) => e.text) || null;
  return (
    <li className="flag">
      <div className="flag-top">
        <div>
          <b>{f.en}</b>
          <span className="src">{SOURCE_LABEL[f.source] || f.source}</span>
        </div>
        {typeof f.points === "number" && f.points > 0 && <span className="pts">+{f.points}</span>}
      </div>
      <div className="hi" lang="hi">{f.hi}</div>
      {ev && <span className="quote">&ldquo;{ev.text}&rdquo;</span>}
    </li>
  );
}

export function Verdict({
  r, ai, aiLoading, onAskAi, onSpeak, onReport, onSafe, feedbackSent,
}: {
  r: Result; ai: AiOut | null; aiLoading: boolean; onAskAi: () => void;
  onSpeak: (lang: "hi-IN" | "en-IN") => void; onReport: (id: string) => void; onSafe: () => void; feedbackSent: boolean;
}) {
  const t = r.timings_ms;
  const ids = Array.from(new Set(r.payments.map((p) => p.pa).filter(Boolean)));
  return (
    <section aria-live="polite" aria-label="Result">
      <div className={`verdict ${r.band}`}>
        <div className="v-top">
          <div className="score" aria-label={`Risk ${r.score} out of 100`}>{r.score}</div>
          <div>
            <div className="v-head">{r.headline.en}</div>
            <div className="v-head-hi" lang="hi">{r.headline.hi}</div>
            {r.band !== "green" && (
              <div className="v-type">{r.title.en} · <span lang="hi">{r.title.hi}</span></div>
            )}
          </div>
        </div>
        <div className="action">
          {r.action.en}
          <span className="hi" lang="hi">{r.action.hi}</span>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn small navy" onClick={() => onSpeak("hi-IN")}>Read aloud in Hindi</button>
          <button className="btn small ghost" onClick={() => onSpeak("en-IN")}>Read in English</button>
        </div>
        <div className="timing">
          Checked in {t.server ?? t.total} ms on the server
          {t.ocr ? ` · text reading ${t.ocr} ms` : ""}
          {" · "}rules {t.rules} ms · community {t.community} ms · model {t.model} ms
        </div>
      </div>

      <ActNow r={r} />

      {r.payments.map((p, i) => (
        <div className="pay" key={i}>
          <b>
            {p.source === "collect" ? "This request takes money FROM you" : "Paying this QR sends money FROM you"}
          </b>
          <div className="hi muted" lang="hi">
            {p.source === "collect" ? "यह रिक्वेस्ट आपके खाते से पैसे लेती है" : "यह QR स्कैन करके पेमेंट करने से आपके पैसे जाते हैं"}
          </div>
          <dl>
            <dt>Pays to</dt><dd>{p.pa || "unknown"}</dd>
            <dt>Name shown</dt><dd>{p.pn || "none"}</dd>
            <dt>Amount</dt><dd>{p.am ? `₹${p.am.toLocaleString("en-IN")}` : "you type it"}</dd>
            {p.tn && (<><dt>Note</dt><dd>{p.tn}</dd></>)}
          </dl>
        </div>
      ))}

      {r.ocr && (
        <p className="note">
          {r.ocr.error ? <span className="err">{r.ocr.error}. </span> : null}
          {r.ocr.low_confidence && !r.ocr.error ? "The text in this image was hard to read. Check the text below and fix it if needed. " : ""}
        </p>
      )}

      {r.flags.length > 0 && (
        <>
          <h2 style={{ marginTop: 18 }}>Why · <span lang="hi">क्यों</span></h2>
          <ul className="flags">{r.flags.map((f) => <FlagItem key={f.id} f={f} />)}</ul>
        </>
      )}
      {r.text && <Highlighted text={r.text} flags={[...r.flags, ...(ai?.flags || [])]} />}

      <div className="panel" style={{ marginTop: 14 }}>
        <h2>AI second opinion</h2>
        {aiLoading && <p className="muted">The AI analyst is reading the message. The verdict above is already final unless it finds more.</p>}
        {!aiLoading && ai && !ai.available && <p className="muted">{ai.note || "AI check unavailable."} The verdict above still stands.</p>}
        {!aiLoading && ai?.available && (
          <>
            {ai.flags.length === 0 ? (
              <p className="muted">No extra warning signs found{ai.overall === "not_sure" ? " (AI is not sure)" : ""}.</p>
            ) : (
              <ul className="flags">{ai.flags.map((f) => <FlagItem key={f.id} f={f} />)}</ul>
            )}
            <p className="note">
              Every AI point must quote the exact words from your message.
              {ai.dropped ? ` ${ai.dropped} point${ai.dropped > 1 ? "s were" : " was"} removed because the quote was not in your message.` : ""}
              {ai.ms ? ` Took ${ai.ms} ms.` : ""}
            </p>
          </>
        )}
        {!aiLoading && !ai && (
          <>
            <p className="muted">Gemini reads the message again and explains any extra warning signs, in English and Hindi.</p>
            <button className="btn small navy" onClick={onAskAi} disabled={!r.text}>Ask AI to explain · <span lang="hi">AI से पूछें</span></button>
          </>
        )}
      </div>

      <div className="row" style={{ marginTop: 14 }}>
        {ids.map((id) => (
          <button key={id} className="btn ghost" onClick={() => onReport(id)}>Report {id}</button>
        ))}
        <button className="btn ghost" onClick={onSafe} disabled={feedbackSent}>
          {feedbackSent ? "Thanks, sent for review" : "This was safe, wrong warning"}
        </button>
      </div>
    </section>
  );
}

const STAGE: Record<string, "fear" | "lure" | "trap"> = {
  utility: "fear", kyc: "fear", urgency: "fear", generic: "fear",
  lottery: "lure", mistaken: "lure", job: "lure", investment: "lure",
  refund_qr: "trap", collect: "trap", impersonation: "trap", secret: "trap", remote: "trap",
  phishing_link: "trap", community: "trap",
};
const STAGE_TEXT = {
  fear: ["Scare", "डराना"], lure: ["Bait", "लालच"], trap: ["Payment trap", "पैसे का जाल"],
} as const;

export type SessionItem = { at: string; label: string; r: Result };

export function Incident({ items, onClear }: { items: SessionItem[]; onClear: () => void }) {
  const risky = items.filter((i) => i.r.band !== "green");
  if (items.length < 2) return null;
  const stages = risky.map((i) => STAGE[i.r.scam_type_key || "generic"] || "fear");
  const story = Array.from(new Set(stages));
  const linked = risky.length >= 2;
  return (
    <section className="panel" style={{ marginTop: 18 }}>
      <h2>These messages together</h2>
      {linked ? (
        <p>
          <b>{risky.length} of {items.length} checks look like one scam:</b>{" "}
          {story.map((s) => STAGE_TEXT[s][0]).join(" → ")}.{" "}
          <span lang="hi">{story.map((s) => STAGE_TEXT[s][1]).join(" → ")}</span>
        </p>
      ) : (
        <p className="muted">Only one of these checks looks risky, so they are not linked.</p>
      )}
      <ol style={{ paddingLeft: 20 }}>
        {items.map((i, k) => (
          <li key={k} style={{ marginBottom: 6 }}>
            <span className="chip">{i.at}</span> {i.label}: <b>{i.r.headline.en}</b> ({i.r.score})
            {i.r.band !== "green" && <> · {STAGE_TEXT[STAGE[i.r.scam_type_key || "generic"] || "fear"][0]}</>}
          </li>
        ))}
      </ol>
      <button className="btn small ghost" onClick={onClear}>Start a new set</button>
    </section>
  );
}
