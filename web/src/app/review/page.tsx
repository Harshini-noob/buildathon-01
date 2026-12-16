"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { API, get } from "@/lib/api";
import {
  IconCheckCircle,
  IconClipboardCheck,
  IconLock,
  IconRefresh,
  IconSearch,
  IconShieldAlert,
  IconX,
} from "@/components/Icons";
import { Badge, EmptyState, ErrorAlert, Skeleton, type BadgeTone } from "@/components/ui";
import { CountUp } from "@/components/CountUp";
import { RevealOnScroll } from "@/components/RevealOnScroll";

type Item = {
  id: number;
  text: string;
  score: number;
  band: string;
  flag_ids: string;
  verdict: string;
  comment: string;
  status: string;
  created_at: string;
};
type Data = {
  items: Item[];
  rule_false_positives: Record<string, number>;
  rule_hits: Record<string, number>;
};

type StatusFilter = "all" | "open" | "confirmed_fp" | "rejected";

const STATUS_META: Record<string, { label: string; tone: BadgeTone }> = {
  open: { label: "Open", tone: "amber" },
  confirmed_fp: { label: "Confirmed FP", tone: "teal" },
  rejected: { label: "Confirmed Scam", tone: "red" },
};

export default function Review() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [ruleQuery, setRuleQuery] = useState("");
  const [pendingAction, setPendingAction] = useState<{ id: number; status: string } | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [hasToken, setHasToken] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setD(await get<Data>("/feedback"));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message.includes("Failed to fetch") ? "Could not reach the Kavach API server." : (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try { setHasToken(Boolean(localStorage.getItem("kavach-review-token"))); } catch {}
    });
    const t = window.setTimeout(() => { void load(); }, 0);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [load]);

  useEffect(() => {
    if (!pendingAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPendingAction(null);
        setTokenInput("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingAction]);

  const submitStatus = async (id: number, status: string, explicitToken?: string) => {
    const token = explicitToken ?? (localStorage.getItem("kavach-review-token") || "");
    const res = await fetch(`${API}/feedback/${id}/status?status=${status}`, {
      method: "POST",
      headers: { "x-review-token": token },
    });
    if (res.status === 401) {
      if (explicitToken !== undefined) {
        localStorage.removeItem("kavach-review-token");
        setHasToken(false);
        setErr("Invalid reviewer token. Please try again.");
      }
      setPendingAction({ id, status });
      return;
    }
    if (!res.ok) {
      setErr(`Failed to update case #${id} (HTTP ${res.status}).`);
      return;
    }
    if (explicitToken) {
      localStorage.setItem("kavach-review-token", explicitToken);
      setHasToken(true);
    }
    setPendingAction(null);
    setTokenInput("");
    setErr(null);
    void load();
  };

  const rules = useMemo(() => {
    if (!d) return [];
    const q = ruleQuery.trim().toLowerCase();
    return Object.entries(d.rule_hits)
      .map(([id, hits]) => ({ id, hits, fp: d.rule_false_positives[id] || 0 }))
      .filter((r) => !q || r.id.toLowerCase().includes(q))
      .sort((a, b) => b.fp - a.fp || b.hits - a.hits);
  }, [d, ruleQuery]);

  const filteredItems = useMemo(() => {
    if (!d) return [];
    return d.items.filter((i) => statusFilter === "all" || i.status === statusFilter);
  }, [d, statusFilter]);

  const openCount = d ? d.items.filter((i) => i.status === "open").length : 0;
  const confirmedFpCount = d ? d.items.filter((i) => i.status === "confirmed_fp").length : 0;

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div className="page-header-main">
          <div className="eyebrow">
            <IconClipboardCheck size={14} />
            <span>Quality &amp; Calibration</span>
          </div>
          <h1>False-positive review</h1>
          <p className="lead">
            Cases flagged as &ldquo;This was safe&rdquo; appear here with digits masked. Review rule accuracy and triage noisy warnings first.
          </p>
        </div>
        <div className="row-tight">
          {hasToken && (
            <button
              type="button"
              className="btn small ghost"
              onClick={() => {
                localStorage.removeItem("kavach-review-token");
                setHasToken(false);
              }}
            >
              <IconLock size={14} /> Clear token
            </button>
          )}
          <button type="button" className="btn small navy" onClick={() => void load()} disabled={loading}>
            <IconRefresh size={14} /> Refresh
          </button>
        </div>
      </div>

      {err && <ErrorAlert title="Review console error" message={err} />}

      {loading && !d && (
        <div className="stack-lg" aria-busy="true" aria-label="Loading feedback">
          <div className="kpi-grid">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="kpi-card">
                <Skeleton height={14} width="55%" />
                <Skeleton height={30} width="40%" />
              </div>
            ))}
          </div>
          <div className="grid2">
            <div className="panel"><Skeleton height={220} /></div>
            <div className="panel"><Skeleton height={220} /></div>
          </div>
        </div>
      )}

      {d && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card rise-in stagger-1">
              <div className="kpi-top"><span>Total cases</span></div>
              <div className="kpi-value"><CountUp value={d.items.length} /></div>
              <div className="kpi-foot">Feedback submissions</div>
            </div>
            <div className="kpi-card rise-in stagger-2">
              <div className="kpi-top"><span>Open queue</span></div>
              <div className="kpi-value" style={{ color: openCount > 0 ? "var(--amber)" : undefined }}><CountUp value={openCount} /></div>
              <div className="kpi-foot">Awaiting triage</div>
            </div>
            <div className="kpi-card rise-in stagger-3">
              <div className="kpi-top"><span>Confirmed wrong</span></div>
              <div className="kpi-value" style={{ color: "var(--accent)" }}><CountUp value={confirmedFpCount} /></div>
              <div className="kpi-foot">Marked false positive</div>
            </div>
            <div className="kpi-card rise-in stagger-4">
              <div className="kpi-top"><span>Active rules</span></div>
              <div className="kpi-value"><CountUp value={Object.keys(d.rule_hits).length} /></div>
              <div className="kpi-foot">Tracked rule IDs</div>
            </div>
          </div>

          <RevealOnScroll delay={60}>
          <div className="grid2">
            {/* Rules Hit / FP Table */}
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Rule accuracy breakdown</h2>
                  <p className="panel-head-sub">Sorted by most false-positive reports first.</p>
                </div>
              </div>
              <div className="input-with-icon" style={{ marginBottom: 12 }}>
                <IconSearch size={16} />
                <input
                  type="search"
                  aria-label="Filter rules by ID"
                  placeholder="Filter rule ID…"
                  value={ruleQuery}
                  onChange={(e) => setRuleQuery(e.target.value)}
                />
              </div>
              {Object.keys(d.rule_hits).length === 0 ? (
                <EmptyState icon={<IconShieldAlert size={18} />} title="No rule triggers recorded yet" description="Run checks on the Analyzer page to populate hit rates." />
              ) : rules.length === 0 ? (
                <EmptyState icon={<IconSearch size={18} />} title="No matching rule ID" />
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Rule ID</th>
                        <th>Fired</th>
                        <th>Wrong</th>
                        <th>Wrong rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rules.map((r) => {
                        const rate = r.hits ? Math.round((r.fp / r.hits) * 100) : 0;
                        return (
                          <tr key={r.id}>
                            <td className="td-id">{r.id}</td>
                            <td className="tnum">{r.hits}</td>
                            <td className="tnum" style={{ fontWeight: r.fp > 0 ? 700 : 500, color: r.fp > 0 ? "var(--amber)" : undefined }}>
                              {r.fp}
                            </td>
                            <td style={{ minWidth: 110 }}>
                              <div className="row-tight" style={{ gap: 8, flexWrap: "nowrap" }}>
                                <div className="bar-track" style={{ flex: 1, height: 7 }}>
                                  <span
                                    className="bar-fill"
                                    style={{
                                      width: `${Math.min(100, rate)}%`,
                                      background: rate >= 25 ? "var(--red-solid)" : rate > 0 ? "var(--amber-solid)" : "var(--green-solid)",
                                    }}
                                  />
                                </div>
                                <span className="tnum" style={{ fontSize: 12.5, fontWeight: 700, minWidth: 34, textAlign: "right" }}>
                                  {r.hits ? `${rate}%` : "–"}
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Feedback Cases */}
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Submitted cases ({filteredItems.length})</h2>
                  <p className="panel-head-sub">Long digit sequences are masked server-side before display.</p>
                </div>
                <div className="filter-pills" role="group" aria-label="Filter cases by status">
                  {(["all", "open", "confirmed_fp", "rejected"] as StatusFilter[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className="filter-pill"
                      aria-pressed={statusFilter === st}
                      onClick={() => setStatusFilter(st)}
                    >
                      {st === "all" ? "All" : st === "open" ? "Open" : st === "confirmed_fp" ? "Confirmed FP" : "Scam"}
                    </button>
                  ))}
                </div>
              </div>

              {d.items.length === 0 ? (
                <EmptyState icon={<IconCheckCircle size={18} />} title="No feedback submitted yet" description="When a user taps 'This was safe, wrong warning', the masked case appears here." />
              ) : filteredItems.length === 0 ? (
                <EmptyState icon={<IconSearch size={18} />} title="No cases match this status" />
              ) : (
                <ul className="flags" style={{ marginTop: 0 }}>
                  {filteredItems.map((i) => {
                    const sm = STATUS_META[i.status] || { label: i.status.replace("_", " "), tone: "neutral" as BadgeTone };
                    const flagList = (i.flag_ids || "").split(",").filter(Boolean);
                    const bandTone: BadgeTone = i.band === "red" ? "red" : i.band === "amber" ? "amber" : i.band === "green" ? "green" : "neutral";
                    return (
                      <li key={i.id} className="flag">
                        <div className="flag-top">
                          <div className="flag-badges">
                            <Badge tone="neutral" className="tnum">#{i.id}</Badge>
                            <Badge tone={bandTone} className="tnum">Score {i.score} · {i.band}</Badge>
                            <Badge tone="neutral">User: {i.verdict}</Badge>
                          </div>
                          <Badge tone={sm.tone}>{sm.label}</Badge>
                        </div>

                        <div className="msg-box" style={{ marginTop: 10, maxHeight: 132, overflow: "auto", padding: "10px 12px", fontSize: 13.5 }}>
                          {i.text || "(no text submitted)"}
                        </div>

                        {i.comment && (
                          <p className="note" style={{ marginTop: 6 }}>
                            <strong>Comment:</strong> {i.comment}
                          </p>
                        )}

                        <div className="row-tight" style={{ marginTop: 8 }}>
                          <span className="note" style={{ fontSize: 12 }}>Rules:</span>
                          {flagList.length === 0 ? (
                            <span className="note" style={{ fontSize: 12 }}>none</span>
                          ) : (
                            flagList.map((fid) => (
                              <span key={fid} className="chip mono" style={{ fontSize: 11 }}>{fid}</span>
                            ))
                          )}
                          <span className="note tnum" style={{ marginLeft: "auto", fontSize: 11.5 }}>
                            {new Date(i.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                          </span>
                        </div>

                        <div className="row" style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className="btn small ghost"
                            disabled={i.status === "confirmed_fp"}
                            onClick={() => void submitStatus(i.id, "confirmed_fp")}
                          >
                            Confirm wrong warning
                          </button>
                          <button
                            type="button"
                            className="btn small subtle"
                            disabled={i.status === "rejected"}
                            onClick={() => void submitStatus(i.id, "rejected")}
                          >
                            It really was a scam
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
          </RevealOnScroll>
        </>
      )}

      {/* Inline Reviewer Token Modal (replaces window.prompt while preserving x-review-token contract) */}
      {pendingAction && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="token-modal-title"
          onClick={() => { setPendingAction(null); setTokenInput(""); }}
        >
          <div className="modal-card fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head" style={{ marginBottom: 10 }}>
              <div>
                <h2 id="token-modal-title" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <IconLock size={16} style={{ color: "var(--accent)" }} />
                  Reviewer token required
                </h2>
                <p className="panel-head-sub">Protected action on case #{pendingAction.id}.</p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => { setPendingAction(null); setTokenInput(""); }}
                style={{ border: 0, background: "transparent", cursor: "pointer", color: "var(--quiet)", padding: 4 }}
              >
                <IconX size={18} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!tokenInput.trim()) return;
                void submitStatus(pendingAction.id, pendingAction.status, tokenInput.trim());
              }}
            >
              <div className="field">
                <label htmlFor="review-token-input">X-Review-Token</label>
                <input
                  id="review-token-input"
                  type="password"
                  autoFocus
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Enter reviewer token"
                />
                <div className="field-hint">Stored locally in your browser so you don&apos;t need to re-enter it.</div>
              </div>
              <div className="row" style={{ marginTop: 14 }}>
                <button type="submit" className="btn navy" disabled={!tokenInput.trim()}>
                  Verify &amp; update
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => { setPendingAction(null); setTokenInput(""); }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
