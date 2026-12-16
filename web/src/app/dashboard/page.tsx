"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { get } from "@/lib/api";
import {
  IconActivity,
  IconAlertTriangle,
  IconClock,
  IconFlag,
  IconPause,
  IconPlay,
  IconRefresh,
  IconSearch,
  IconShieldAlert,
  IconShieldCheck,
  IconUsers,
} from "@/components/Icons";
import { Badge, EmptyState, ErrorAlert, Skeleton } from "@/components/ui";
import { CountUp } from "@/components/CountUp";
import { RevealOnScroll } from "@/components/RevealOnScroll";

type Stats = {
  top_types: { type: string; count: number }[];
  new_today: { identifier: string; kind: string; reporters: number; first: string }[];
  most_reported: { identifier: string; kind: string; reporters: number; flagged: boolean }[];
  checks_today: number;
  red_today: number;
  reports_total: number;
  latency_ms: { p50: number | null; p95: number | null };
  hourly: Record<string, number>;
  generated_at: string;
};

type KindFilter = "all" | "upi" | "phone";
type StatusFilter = "all" | "flagged" | "reported";

export default function Dashboard() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [updated, setUpdated] = useState<string>("");
  const [live, setLive] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const d = await get<Stats>("/stats");
      setS(d);
      setErr(null);
      setUpdated(new Date().toLocaleTimeString("en-IN"));
    } catch (e) {
      setErr((e as Error).message.includes("Failed to fetch") ? "Could not reach the Kavach API server." : (e as Error).message);
    } finally {
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { void load(false); }, 0);
    if (!live) return () => window.clearTimeout(t);
    const id = window.setInterval(() => { void load(false); }, 3000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(id);
    };
  }, [live, load]);

  const maxType = Math.max(1, ...(s?.top_types.map((t) => t.count) || [1]));
  const totalTypeCount = (s?.top_types || []).reduce((sum, t) => sum + t.count, 0);
  const hours = Array.from({ length: 24 }, (_, h) => s?.hourly?.[h] || 0);
  const hmax = Math.max(1, ...hours);
  const catchRate = s && s.checks_today > 0 ? Math.round((s.red_today / s.checks_today) * 100) : null;

  const q = query.trim().toLowerCase();

  const filteredNewToday = useMemo(() => {
    if (!s) return [];
    return s.new_today.filter((n) => {
      if (kindFilter !== "all" && n.kind !== kindFilter) return false;
      if (q && !n.identifier.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [s, kindFilter, q]);

  const filteredMostReported = useMemo(() => {
    if (!s) return [];
    return s.most_reported.filter((n) => {
      if (kindFilter !== "all" && n.kind !== kindFilter) return false;
      if (statusFilter === "flagged" && !n.flagged) return false;
      if (statusFilter === "reported" && n.flagged) return false;
      if (q && !n.identifier.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [s, kindFilter, statusFilter, q]);

  return (
    <div className="stack-lg">
      {/* Header with Live Controls */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div className="page-header-main">
          <div className="eyebrow">
            <IconActivity size={14} />
            <span>Community Telemetry</span>
          </div>
          <h1>Live scam reports</h1>
          <p className="lead">
            Real-time snapshot of checks, high-risk detections, and community-reported UPI IDs and phone numbers.
          </p>
        </div>

        <div className="row-tight">
          <span className="live-indicator" aria-live="polite">
            <span className={`live-dot${err ? " error" : live ? " pulse" : " paused"}`} aria-hidden="true" />
            <span>
              {err ? "Disconnected" : live ? "Live · 3s" : "Paused"}
              {updated ? ` · ${updated}` : ""}
            </span>
          </span>
          <button
            type="button"
            className="btn small ghost"
            onClick={() => setLive((v) => !v)}
            aria-pressed={!live}
          >
            {live ? <><IconPause size={14} /> Pause</> : <><IconPlay size={14} /> Resume</>}
          </button>
          <button
            type="button"
            className="btn small navy"
            onClick={() => void load(true)}
            disabled={refreshing}
          >
            <IconRefresh size={14} /> {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {err && (
        <ErrorAlert
          title="Could not load live stats"
          message={`${err} Displaying ${s ? "the last loaded snapshot" : "no data yet"}.`}
        />
      )}

      {/* Initial Loading Skeletons */}
      {!s && !err && (
        <div className="stack-lg" aria-busy="true" aria-label="Loading dashboard">
          <div className="kpi-grid">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="kpi-card">
                <Skeleton height={16} width="55%" />
                <Skeleton height={34} width="45%" />
                <Skeleton height={12} width="70%" />
              </div>
            ))}
          </div>
          <div className="grid-dash">
            <div className="panel stack-sm"><Skeleton height={22} width="40%" /><Skeleton height={180} /></div>
            <div className="panel stack-sm"><Skeleton height={22} width="45%" /><Skeleton height={180} /></div>
          </div>
        </div>
      )}

      {s && (
        <>
          {/* KPI Row */}
          <div className="kpi-grid">
            <div className="kpi-card rise-in stagger-1">
              <div className="kpi-top">
                <span>Checks today</span>
                <span className="kpi-icon"><IconShieldCheck size={16} /></span>
              </div>
              <div className="kpi-value"><CountUp value={s.checks_today} /></div>
              <div className="kpi-foot">IST calendar day</div>
            </div>

            <div className="kpi-card rise-in stagger-2">
              <div className="kpi-top">
                <span>Likely scams caught</span>
                <span className="kpi-icon red"><IconShieldAlert size={16} /></span>
              </div>
              <div className="kpi-value" style={{ color: s.red_today > 0 ? "var(--red)" : undefined }}>
                <CountUp value={s.red_today} />
              </div>
              <div className="kpi-foot">
                {catchRate !== null ? `${catchRate}% red verdict rate today` : "Red verdicts today"}
              </div>
            </div>

            <div className="kpi-card rise-in stagger-3">
              <div className="kpi-top">
                <span>Community reports</span>
                <span className="kpi-icon"><IconUsers size={16} /></span>
              </div>
              <div className="kpi-value"><CountUp value={s.reports_total} /></div>
              <div className="kpi-foot">Anonymous device reports</div>
            </div>

            <div className="kpi-card rise-in stagger-4">
              <div className="kpi-top">
                <span>Median check time</span>
                <span className="kpi-icon"><IconClock size={16} /></span>
              </div>
              <div className="kpi-value">
                {s.latency_ms.p50 != null ? <CountUp value={Math.round(s.latency_ms.p50)} format={(n) => `${n} ms`} /> : "–"}
              </div>
              <div className="kpi-foot tnum">
                {s.latency_ms.p95 != null ? `p95: ${Math.round(s.latency_ms.p95)} ms` : "Server fast-path latency"}
              </div>
            </div>
          </div>

          {/* Charts Row */}
          <RevealOnScroll>
          <div className="grid-dash">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Top scam categories</h2>
                  <p className="panel-head-sub">Combined from community reports and red verdicts.</p>
                </div>
                {totalTypeCount > 0 && <Badge tone="teal" className="tnum">{totalTypeCount} total</Badge>}
              </div>
              {s.top_types.length === 0 ? (
                <EmptyState
                  icon={<IconFlag size={18} />}
                  title="No scam categories recorded yet"
                  description="Check a suspicious message or submit a report to populate category analytics."
                />
              ) : (
                <div className="bars">
                  {s.top_types.map((t) => {
                    const pct = totalTypeCount ? Math.round((t.count / totalTypeCount) * 100) : 0;
                    return (
                      <div className="bar-row" key={t.type}>
                        <span className="bar-label" title={t.type}>{t.type}</span>
                        <div className="bar-track" role="progressbar" aria-valuenow={t.count} aria-valuemin={0} aria-valuemax={maxType} aria-label={`${t.type}: ${t.count}`}>
                          <span className="bar-fill" style={{ width: `${Math.max(4, (t.count / maxType) * 100)}%` }} />
                        </div>
                        <span className="bar-count" title={`${pct}% of top categories`}>{t.count}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Checks by hour today (IST)</h2>
                  <p className="panel-head-sub">Hourly distribution of risk evaluations on the server.</p>
                </div>
                <Badge tone="neutral" className="tnum">Peak: {Math.max(...hours)}</Badge>
              </div>
              <div className="hourly-chart" role="img" aria-label="Hourly checks chart for today in IST">
                {hours.map((v, h) => {
                  const isPeak = v > 0 && v === hmax;
                  return (
                    <div className="hourly-col" key={h} title={`${String(h).padStart(2, "0")}:00 IST · ${v} check${v === 1 ? "" : "s"}`}>
                      <div
                        className={`hourly-bar${v > 0 ? " active" : ""}${isPeak ? " peak" : ""}`}
                        style={{ height: `${v > 0 ? Math.max(8, (v / hmax) * 100) : 3}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="hourly-axis">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>23:00</span>
              </div>
            </section>
          </div>

          </RevealOnScroll>

          {/* Filter Toolbar for Reported Identifiers */}
          <RevealOnScroll delay={60}>
          <section className="panel" style={{ padding: 14 }}>
            <div className="row" style={{ alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div className="input-with-icon" style={{ flex: "1 1 260px", maxWidth: 420 }}>
                <IconSearch size={16} />
                <input
                  type="search"
                  aria-label="Search reported UPI IDs or mobile numbers"
                  placeholder="Search UPI ID or mobile number…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className="row-tight">
                <div className="filter-pills" role="group" aria-label="Filter by identifier type">
                  {(["all", "upi", "phone"] as KindFilter[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className="filter-pill"
                      aria-pressed={kindFilter === k}
                      onClick={() => setKindFilter(k)}
                    >
                      {k === "all" ? "All types" : k === "upi" ? "UPI IDs" : "Phone"}
                    </button>
                  ))}
                </div>

                <div className="filter-pills" role="group" aria-label="Filter by community flag status">
                  {(["all", "flagged", "reported"] as StatusFilter[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className="filter-pill"
                      aria-pressed={statusFilter === st}
                      onClick={() => setStatusFilter(st)}
                    >
                      {st === "all" ? "All statuses" : st === "flagged" ? "Flagged (3+)" : "Reported"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          </RevealOnScroll>

          {/* Tables Row */}
          <RevealOnScroll delay={90}>
          <div className="grid2">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Most reported identifiers</h2>
                  <p className="panel-head-sub">3+ distinct device reports mark an identifier as community flagged (not bank verified).</p>
                </div>
                <Badge tone="neutral" className="tnum">{filteredMostReported.length}</Badge>
              </div>
              {s.most_reported.length === 0 ? (
                <EmptyState icon={<IconUsers size={18} />} title="No reports yet" description="User-submitted UPI IDs and phone numbers will appear here." />
              ) : filteredMostReported.length === 0 ? (
                <EmptyState icon={<IconSearch size={18} />} title="No matching identifiers" description="Try clearing the search query or changing the filters." />
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>UPI ID / Number</th>
                        <th>Type</th>
                        <th>Reporters</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMostReported.map((n) => (
                        <tr key={n.identifier}>
                          <td className="td-id">{n.identifier}</td>
                          <td><Badge tone="neutral">{n.kind.toUpperCase()}</Badge></td>
                          <td className="tnum" style={{ fontWeight: 700 }}>{n.reporters}</td>
                          <td>
                            {n.flagged ? (
                              <Badge tone="red">
                                <IconAlertTriangle size={12} /> Community flagged
                              </Badge>
                            ) : (
                              <Badge tone="amber">Reported</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>New handles reported today</h2>
                  <p className="panel-head-sub">Identifiers seen for the first time today (IST).</p>
                </div>
                <Badge tone="neutral" className="tnum">{filteredNewToday.length}</Badge>
              </div>
              {s.new_today.length === 0 ? (
                <EmptyState icon={<IconClock size={18} />} title="None reported yet today" description="Newly spotted UPI IDs and phone numbers appear in real time." />
              ) : filteredNewToday.length === 0 ? (
                <EmptyState icon={<IconSearch size={18} />} title="No matching handles today" description="Try adjusting the type filter or search term." />
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>UPI ID / Number</th>
                        <th>Type</th>
                        <th>Reports</th>
                        <th>First seen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredNewToday.map((n) => (
                        <tr key={n.identifier}>
                          <td className="td-id">{n.identifier}</td>
                          <td><Badge tone="neutral">{n.kind.toUpperCase()}</Badge></td>
                          <td className="tnum" style={{ fontWeight: 700 }}>{n.reporters}</td>
                          <td className="tnum muted">
                            {new Date(n.first).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
          </RevealOnScroll>
        </>
      )}
    </div>
  );
}
