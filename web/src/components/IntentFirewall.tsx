"use client";
import type { Flag, Payment } from "@/lib/api";
import { IconAlertTriangle, IconArrowDownLeft, IconArrowUpRight, IconBan, IconShieldAlert } from "./Icons";
import { Badge } from "./ui";

const SOURCE_TEXT: Record<string, string> = {
  qr: "Scanned QR Code",
  link: "UPI Payment Link",
  collect: "UPI Collect Request",
};

export function IntentFirewall({ payments, flags }: { payments: Payment[]; flags: Flag[] }) {
  const mismatch = flags.find((f) => f.id === "intent_mismatch");
  const amountMismatch = flags.find((f) => f.id === "amount_mismatch");
  const collectFlag = flags.find((f) => f.id === "collect_request");

  if (!payments.length && !mismatch && !amountMismatch && !collectFlag) return null;

  const isAlert = Boolean(mismatch || amountMismatch);
  const primary = payments[0] || null;
  const claimEvidence = mismatch?.evidence.find((e) => e.text)?.text || null;

  return (
    <section
      className={`firewall-card${isAlert ? "" : " neutral"}`}
      aria-label="Transaction Intent Firewall"
    >
      <div className="firewall-head">
        <span className="firewall-title">
          <IconShieldAlert size={16} />
          <span>Transaction Intent Firewall</span>
        </span>
        {mismatch ? (
          <Badge tone="red">
            <IconBan size={12} />
            Contradiction Detected
          </Badge>
        ) : amountMismatch ? (
          <Badge tone="amber">
            <IconAlertTriangle size={12} />
            Amount Mismatch
          </Badge>
        ) : (
          <Badge tone="navy">Outgoing Payment Check</Badge>
        )}
      </div>

      <div className="firewall-body">
        {mismatch && primary ? (
          <div className="firewall-compare">
            <div className="fw-side claim">
              <span className="fw-side-kicker">
                <IconArrowDownLeft size={14} />
                Message Claims · Money In
              </span>
              <div className="fw-side-big">Promises you receive money</div>
              <div className="fw-side-sub hi" lang="hi">मैसेज पैसे मिलने का दावा करता है</div>
              {claimEvidence && (
                <span className="fw-quote">&ldquo;{claimEvidence}&rdquo;</span>
              )}
            </div>

            <div className="firewall-vs pulse-ring" aria-label="contradicts">≠</div>

            <div className="fw-side actual">
              <span className="fw-side-kicker">
                <IconArrowUpRight size={14} />
                Actual Instruction · Money Out
              </span>
              <div className="fw-side-big">
                {primary.am != null && primary.am > 0
                  ? `Sends ₹${primary.am.toLocaleString("en-IN")} OUT`
                  : "Moves money OUT of your account"}
              </div>
              <div className="fw-side-sub">
                {SOURCE_TEXT[primary.source] || "UPI payment instruction"}
                {primary.pn ? ` to ${primary.pn}` : ""}
              </div>
              {primary.pa && <span className="mono" style={{ fontSize: 12.5, fontWeight: 600, overflowWrap: "anywhere" }}>{primary.pa}</span>}
            </div>
          </div>
        ) : null}

        {mismatch && (
          <div className="firewall-explain">
            {mismatch.en}
            <span className="hi" lang="hi">{mismatch.hi}</span>
          </div>
        )}

        {amountMismatch && (
          <div className="alert warn" style={{ marginTop: mismatch ? 12 : 0 }}>
            <IconAlertTriangle size={17} />
            <div>
              <strong style={{ display: "block", marginBottom: 2 }}>{amountMismatch.en}</strong>
              <span className="hi" lang="hi" style={{ fontSize: 13 }}>{amountMismatch.hi}</span>
            </div>
          </div>
        )}

        {collectFlag && !mismatch && (
          <div className="alert warn" style={{ marginBottom: payments.length ? 12 : 0 }}>
            <IconAlertTriangle size={17} />
            <div>
              <strong style={{ display: "block", marginBottom: 2 }}>{collectFlag.en}</strong>
              <span className="hi" lang="hi" style={{ fontSize: 13 }}>{collectFlag.hi}</span>
            </div>
          </div>
        )}

        {payments.map((p, idx) => (
          <div key={`${p.pa}-${idx}`} style={{ marginTop: idx === 0 && (mismatch || amountMismatch) ? 14 : idx > 0 ? 12 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <IconArrowUpRight size={15} style={{ color: "var(--red)" }} />
                {p.source === "collect"
                  ? "This collect request takes money FROM you"
                  : p.source === "link"
                    ? "This UPI link sends money FROM you"
                    : "Paying this QR sends money FROM you"}
              </strong>
              <Badge tone="red">Direction: OUT</Badge>
            </div>
            <div className="hi muted" lang="hi" style={{ fontSize: 13, marginTop: 2 }}>
              {p.source === "collect"
                ? "यह रिक्वेस्ट आपके खाते से पैसे लेती है"
                : "यह QR स्कैन करके पेमेंट करने से आपके पैसे जाते हैं"}
            </div>
            <dl className="pay-dl">
              <dt>Source</dt>
              <dd>{SOURCE_TEXT[p.source] || p.source}</dd>
              <dt>Pays to (VPA)</dt>
              <dd className="mono">{p.pa || "unknown"}</dd>
              <dt>Payee name</dt>
              <dd>{p.pn || "none shown"}</dd>
              <dt>Amount</dt>
              <dd className="tnum">{p.am != null && p.am > 0 ? `₹${p.am.toLocaleString("en-IN")}` : "Not set (you enter amount)"}</dd>
              {p.tn && (
                <>
                  <dt>Request note</dt>
                  <dd>{p.tn}</dd>
                </>
              )}
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}
