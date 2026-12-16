"use client";
import { Fragment } from "react";
import type { AiOut, Flag, Result } from "@/lib/api";
import { ActNow } from "./Act";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconFlag,
  IconShieldAlert,
  IconShieldCheck,
  IconSparkles,
  IconTrash,
  IconVolume,
} from "./Icons";
import { IntentFirewall } from "./IntentFirewall";
import { ScoreGauge } from "./ScoreGauge";
import { Badge, Skeleton, type BadgeTone } from "./ui";

const SOURCE_LABEL: Record<string, string> = {
  rule: "Detection Rule",
  firewall: "Intent Firewall",
  handle: "UPI Handle Check",
  community: "Community Report",
  ai: "AI (Quote Verified)",
};

const BAND_META: Record<"red" | "amber" | "green", { label: string; tone: BadgeTone }> = {
  red: { label: "High Risk · Red", tone: "red" },
  amber: { label: "Suspicious · Amber", tone: "amber" },
  green: { label: "Low Risk · Green", tone: "green" },
};

function flagSeverity(f: Flag): { label: string; tone: BadgeTone } {
  if ((f.floor ?? 0) >= 70 || f.weight >= 0.55) return { label: "Critical", tone: "red" };
  if (f.weight >= 0.35) return { label: "High", tone: "amber" };
  if (f.weight >= 0.2) return { label: "Medium", tone: "neutral" };
  return { label: "Info", tone: "neutral" };
}

export function Highlighted({ text, flags }: { text: string; flags: Flag[] }) {
  const max = text.length;
  const spans = flags
    .flatMap((f) =>
      f.evidence
        .filter((e) => e.start >= 0 && e.end > e.start && e.start < max)
        .map((e) => [Math.max(0, e.start), Math.min(max, e.end)] as const),
    )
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
    if (s > pos) parts.push(<Fragment key={`t${i}`}>{text.slice(pos, s)}</Fragment>);
    parts.push(<mark className="hl" key={`m${i}`}>{text.slice(s, e)}</mark>);
    pos = e;
  });
  if (pos < text.length) parts.push(<Fragment key="end">{text.slice(pos)}</Fragment>);

  return (
    <div className="msg-box" aria-label="Submitted message with detected warning phrases highlighted">
      {parts}
    </div>
  );
}

function FlagItem({ f }: { f: Flag }) {
  const ev = f.evidence.find((e) => e.text) || null;
  const sev = flagSeverity(f);
  return (
    <li className="flag">
      <div className="flag-top">
        <div className="flag-title-wrap">
          <div className="flag-title">{f.en}</div>
          <div className="flag-badges">
            <Badge tone={sev.tone}>{sev.label}</Badge>
            <Badge tone={f.source === "firewall" ? "red" : f.source === "ai" ? "teal" : "neutral"}>
              {SOURCE_LABEL[f.source] || f.source}
            </Badge>
            {f.category && <span className="note" style={{ fontSize: 12 }}>Category: {f.category.replace(/_/g, " ")}</span>}
          </div>
        </div>
        {typeof f.points === "number" && f.points > 0 && (
          <span className="pts" title="Contribution to risk score">+{f.points} pts</span>
        )}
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
  const bandMeta = BAND_META[r.band];
  const ActionIcon = r.band === "red" ? IconShieldAlert : r.band === "amber" ? IconAlertTriangle : IconShieldCheck;

  const hasFirewallContent =
    r.payments.length > 0 || r.flags.some((f) => f.source === "firewall");

  return (
    <section aria-live="polite" aria-label="Risk analysis result" className="stack-md fade-in">
      {/* Primary Verdict Summary */}
      <div className={`verdict-card ${r.band}`}>
        <div className="verdict-top">
          <ScoreGauge score={r.score} band={r.band} />
          <div className="verdict-meta">
            <div className="verdict-status-row">
              <Badge tone={bandMeta.tone}>{bandMeta.label}</Badge>
              {r.scam_type && <Badge tone="navy">{r.scam_type}</Badge>}
            </div>
            <div className="verdict-head">{r.headline.en}</div>
            <div className="verdict-head-hi hi" lang="hi">{r.headline.hi}</div>
            {r.band !== "green" && (
              <div className="verdict-type">
                <span>{r.title.en}</span>
                <span aria-hidden="true">·</span>
                <span lang="hi" className="hi">{r.title.hi}</span>
              </div>
            )}
          </div>
        </div>

        <div className="verdict-action">
          <div className="verdict-action-icon">
            <ActionIcon size={18} />
          </div>
          <div>
            <div className="verdict-action-en">{r.action.en}</div>
            <span className="verdict-action-hi hi" lang="hi">{r.action.hi}</span>
          </div>
        </div>

        <div className="verdict-controls">
          <button type="button" className="btn small navy" onClick={() => onSpeak("hi-IN")}>
            <IconVolume size={15} /> Read aloud in Hindi
          </button>
          <button type="button" className="btn small ghost" onClick={() => onSpeak("en-IN")}>
            <IconVolume size={15} /> Read in English
          </button>
        </div>

        <div className="telemetry-bar" aria-label="Detection engine timings">
          <span className="telemetry-item">
            <IconClock size={12} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
            Server <b>{t.server ?? t.total} ms</b>
          </span>
          {t.ocr ? <span className="telemetry-item">OCR <b>{t.ocr} ms</b></span> : null}
          <span className="telemetry-item">Rules <b>{t.rules} ms</b></span>
          <span className="telemetry-item">Community <b>{t.community} ms</b></span>
          <span className="telemetry-item">Model <b>{t.model} ms</b></span>
        </div>
      </div>

      {/* Prominent Transaction Intent Firewall */}
      {hasFirewallContent && <IntentFirewall payments={r.payments} flags={r.flags} />}

      {/* Emergency Actions */}
      <ActNow r={r} />

      {/* OCR Quality Warning */}
      {r.ocr && (r.ocr.error || r.ocr.low_confidence) && (
        <div className={`alert ${r.ocr.error ? "error" : "warn"}`}>
          <IconAlertTriangle size={17} />
          <div>
            {r.ocr.error && <span style={{ display: "block", fontWeight: 600 }}>{r.ocr.error}.</span>}
            {r.ocr.low_confidence && !r.ocr.error && (
              <span>The text in this image was hard to read. Check the extracted text below and correct any errors before deciding.</span>
            )}
          </div>
        </div>
      )}

      {/* Detected Red Flags */}
      {r.flags.length > 0 && (
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 8 }}>
            <div>
              <h2>Detected Signals ({r.flags.length}) · <span lang="hi" className="muted" style={{ fontWeight: 600 }}>क्यों</span></h2>
              <p className="panel-head-sub">Exact rules, handle checks, and firewall triggers explaining this verdict.</p>
            </div>
          </div>
          <ul className="flags">
            {r.flags.map((f) => <FlagItem key={f.id} f={f} />)}
          </ul>
        </section>
      )}

      {/* Highlighted Evidence Text */}
      {r.text && (
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h2>Evidence in Submitted Text</h2>
              <p className="panel-head-sub">Matched warning phrases are highlighted directly in the message.</p>
            </div>
          </div>
          <Highlighted text={r.text} flags={[...r.flags, ...(ai?.flags || [])]} />
        </section>
      )}

      {/* AI Second Opinion */}
      <section className="panel">
        <div className="panel-head" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <IconSparkles size={16} style={{ color: "var(--accent)" }} />
              AI Second Opinion
            </h2>
            <p className="panel-head-sub">Optional contextual review. Cannot override the deterministic risk score.</p>
          </div>
          {ai?.model && <Badge tone="teal">{ai.model}</Badge>}
        </div>

        {aiLoading && (
          <div className="stack-sm">
            <p className="muted" style={{ margin: 0 }}>The AI analyst is reviewing the message. The verdict above is already final unless additional quoted evidence is found.</p>
            <Skeleton height={16} width="82%" />
            <Skeleton height={16} width="64%" />
          </div>
        )}
        {!aiLoading && ai && !ai.available && (
          <p className="muted" style={{ margin: 0 }}>{ai.note || "AI check unavailable."} The deterministic verdict above still stands.</p>
        )}
        {!aiLoading && ai?.available && (
          <div className="stack-sm">
            {ai.flags.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No extra warning signs found{ai.overall === "not_sure" ? " (AI is not sure)" : ""}.
              </p>
            ) : (
              <ul className="flags" style={{ marginTop: 0 }}>
                {ai.flags.map((f) => <FlagItem key={f.id} f={f} />)}
              </ul>
            )}
            <p className="note">
              Every AI point must quote the exact words from your message.
              {ai.dropped ? ` ${ai.dropped} unverified point${ai.dropped > 1 ? "s were" : " was"} removed because the quote was missing.` : ""}
              {ai.ms ? ` Completed in ${ai.ms} ms.` : ""}
            </p>
          </div>
        )}
        {!aiLoading && !ai && (
          <div className="row-tight" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <p className="muted" style={{ margin: 0, flex: "1 1 240px" }}>
              Run a second-pass read with Gemini to explain subtle cues in English and Hindi.
            </p>
            <button type="button" className="btn small navy" onClick={onAskAi} disabled={!r.text}>
              <IconSparkles size={14} /> Ask AI to explain · <span lang="hi">AI से पूछें</span>
            </button>
          </div>
        )}
      </section>

      {/* Report & Feedback Footer Controls */}
      <div className="panel" style={{ padding: 14 }}>
        <div className="row-tight" style={{ justifyContent: "space-between" }}>
          <div className="row-tight">
            {ids.map((id) => (
              <button key={id} type="button" className="btn small ghost" onClick={() => onReport(id)}>
                <IconFlag size={14} /> Report <span className="mono">{id}</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn small subtle" onClick={onSafe} disabled={feedbackSent}>
            {feedbackSent ? <><IconCheck size={14} /> Sent for review</> : <><IconCheckCircle size={14} /> This was safe, wrong warning</>}
          </button>
        </div>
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
  fear: ["Scare", "डराना"],
  lure: ["Bait", "लालच"],
  trap: ["Payment trap", "पैसे का जाल"],
} as const;

export type SessionItem = { at: string; label: string; r: Result };

export function Incident({ items, onClear }: { items: SessionItem[]; onClear: () => void }) {
  const risky = items.filter((i) => i.r.band !== "green");
  if (items.length < 2) return null;
  const stages = risky.map((i) => STAGE[i.r.scam_type_key || "generic"] || "fear");
  const story = Array.from(new Set(stages));
  const linked = risky.length >= 2;
  return (
    <section className="panel" style={{ marginTop: 20 }}>
      <div className="panel-head">
        <div>
          <h2>Session Pattern Analysis</h2>
          {linked ? (
            <p className="panel-head-sub">
              <strong>{risky.length} of {items.length} checks appear linked to one scam pattern.</strong>
            </p>
          ) : (
            <p className="panel-head-sub">Only one check looks risky so far, so messages are not linked.</p>
          )}
        </div>
        <button type="button" className="btn small ghost" onClick={onClear}>
          <IconTrash size={14} /> Clear session
        </button>
      </div>
      {linked && (
        <div className="stage-track" aria-label="Attack progression stages">
          {story.map((s, idx) => (
            <Fragment key={s}>
              {idx > 0 && <IconArrowRight size={14} style={{ color: "var(--quiet)" }} />}
              <Badge tone={s === "trap" ? "red" : "amber"}>
                {STAGE_TEXT[s][0]} · <span lang="hi">{STAGE_TEXT[s][1]}</span>
              </Badge>
            </Fragment>
          ))}
        </div>
      )}
      <ol className="incident-list">
        {items.map((i, k) => (
          <li key={k} className="incident-row">
            <Badge tone="neutral" className="tnum">{i.at}</Badge>
            <span style={{ fontWeight: 600 }}>{i.label}</span>
            <Badge tone={i.r.band}>{i.r.headline.en} · {i.r.score}/100</Badge>
            {i.r.band !== "green" && (
              <span className="note">{STAGE_TEXT[STAGE[i.r.scam_type_key || "generic"] || "fear"][0]}</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
