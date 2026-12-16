"use client";
import { useEffect, useState } from "react";
import { get } from "@/lib/api";

type Stats = {
  top_types: { type: string; count: number }[];
  new_today: { identifier: string; kind: string; reporters: number; first: string }[];
  most_reported: { identifier: string; kind: string; reporters: number; flagged: boolean }[];
  checks_today: number; red_today: number; reports_total: number;
  latency_ms: { p50: number | null; p95: number | null };
  hourly: Record<string, number>; generated_at: string;
};

export default function Dashboard() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [updated, setUpdated] = useState<string>("");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await get<Stats>("/stats");
        if (!alive) return;
        setS(d); setErr(null);
        setUpdated(new Date().toLocaleTimeString("en-IN"));
      } catch (e) { if (alive) setErr((e as Error).message); }
    };
    load();
    const id = setInterval(load, 3000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const max = Math.max(1, ...(s?.top_types.map((t) => t.count) || [1]));
  const hours = Array.from({ length: 24 }, (_, h) => s?.hourly?.[h] || 0);
  const hmax = Math.max(1, ...hours);

  return (
    <div>
      <h1>Live scam reports</h1>
      <p className="lead">What people are reporting and checking today. Updates every 3 seconds{updated ? ` · last update ${updated}` : ""}.</p>
      {err && <p className="err" role="alert">Could not load: {err}</p>}
      {!s && !err && <p className="muted">Loading…</p>}
      {s && (
        <>
          <div className="stats">
            <div className="panel stat"><b>{s.checks_today}</b>checks today</div>
            <div className="panel stat"><b>{s.red_today}</b>likely scams caught today</div>
            <div className="panel stat"><b>{s.reports_total}</b>community reports</div>
            <div className="panel stat"><b>{s.latency_ms.p50 != null ? Math.round(s.latency_ms.p50) : "–"} ms</b>typical server time per check</div>
          </div>

          <div className="grid2" style={{ marginTop: 18 }}>
            <section className="panel">
              <h2>Top scam types</h2>
              {s.top_types.length === 0 ? <p className="muted">No scams reported or caught yet.</p> : (
                <div className="bars">
                  {s.top_types.map((t) => (
                    <div className="bar-row" key={t.type}>
                      <span>{t.type}</span>
                      <div className="bar"><i style={{ width: `${(t.count / max) * 100}%` }} /></div>
                      <b>{t.count}</b>
                    </div>
                  ))}
                </div>
              )}
              <p className="note">From community reports and red verdicts.</p>
            </section>

            <section className="panel">
              <h2>New handles reported today</h2>
              {s.new_today.length === 0 ? <p className="muted">None yet today.</p> : (
                <div className="scroll"><table>
                  <thead><tr><th>UPI ID or number</th><th>Reports</th><th>First seen</th></tr></thead>
                  <tbody>{s.new_today.map((n) => (
                    <tr key={n.identifier}>
                      <td style={{ overflowWrap: "anywhere" }}>{n.identifier}</td>
                      <td>{n.reporters}</td>
                      <td>{new Date(n.first).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </section>
          </div>

          <div className="grid2" style={{ marginTop: 18 }}>
            <section className="panel">
              <h2>Most reported</h2>
              {s.most_reported.length === 0 ? <p className="muted">No reports yet.</p> : (
                <div className="scroll"><table>
                  <thead><tr><th>UPI ID or number</th><th>People</th><th>Status</th></tr></thead>
                  <tbody>{s.most_reported.map((n) => (
                    <tr key={n.identifier}>
                      <td style={{ overflowWrap: "anywhere" }}>{n.identifier}</td>
                      <td>{n.reporters}</td>
                      <td>{n.flagged ? <span className="chip" style={{ color: "var(--red)" }}>Community flagged</span> : <span className="chip">Reported</span>}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
              <p className="note">Flagged means 3 or more different people reported it. It is not verified by a bank.</p>
            </section>
            <section className="panel">
              <h2>Checks by hour today (IST)</h2>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 120 }} aria-label="Checks per hour">
                {hours.map((v, h) => (
                  <div key={h} title={`${h}:00 · ${v}`} style={{ flex: 1, background: v ? "var(--accent)" : "var(--line)", height: `${Math.max(3, (v / hmax) * 100)}%`, borderRadius: 3 }} />
                ))}
              </div>
              <div className="row muted" style={{ justifyContent: "space-between", fontSize: 13 }}><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
