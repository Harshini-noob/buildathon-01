"use client";
import { useCallback, useEffect, useState } from "react";
import { API, get } from "@/lib/api";

type Item = { id: number; text: string; score: number; band: string; flag_ids: string; verdict: string; comment: string; status: string; created_at: string };
type Data = { items: Item[]; rule_false_positives: Record<string, number>; rule_hits: Record<string, number> };

export default function Review() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setD(await get<Data>("/feedback")); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const mark = async (id: number, status: string) => {
    const send = (token: string) => fetch(`${API}/feedback/${id}/status?status=${status}`,
      { method: "POST", headers: { "x-review-token": token } });
    let token = localStorage.getItem("kavach-review-token") || "";
    let res = await send(token);
    if (res.status === 401) {
      token = window.prompt("Reviewer token") || "";
      if (!token) return;
      localStorage.setItem("kavach-review-token", token);
      res = await send(token);
      if (res.status === 401) { localStorage.removeItem("kavach-review-token"); setErr("Wrong reviewer token."); return; }
    }
    load();
  };

  const rules = d ? Object.entries(d.rule_hits).map(([id, hits]) => ({ id, hits, fp: d.rule_false_positives[id] || 0 }))
    .sort((a, b) => b.fp - a.fp || b.hits - a.hits) : [];

  return (
    <div>
      <h1>Review wrong warnings</h1>
      <p className="lead">When someone taps &ldquo;This was safe&rdquo;, the case lands here. Rules that are often wrong get fixed first.</p>
      {err && <p className="err">{err}</p>}
      {d && (
        <div className="grid2">
          <section className="panel">
            <h2>Rules: how often they fire and are reported wrong</h2>
            <div className="scroll"><table>
              <thead><tr><th>Rule</th><th>Fired</th><th>Reported wrong</th><th>Wrong rate</th></tr></thead>
              <tbody>{rules.map((r) => (
                <tr key={r.id}><td>{r.id}</td><td>{r.hits}</td><td>{r.fp}</td><td>{r.hits ? Math.round((r.fp / r.hits) * 100) + "%" : "–"}</td></tr>
              ))}</tbody>
            </table></div>
            {rules.length === 0 && <p className="muted">No checks yet.</p>}
          </section>
          <section className="panel">
            <h2>Cases ({d.items.length})</h2>
            {d.items.length === 0 && <p className="muted">No feedback yet.</p>}
            <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
              {d.items.map((i) => (
                <li key={i.id} className="flag">
                  <div className="flag-top">
                    <b>Score {i.score} ({i.band}) · user says {i.verdict}</b>
                    <span className="chip">{i.status.replace("_", " ")}</span>
                  </div>
                  <div className="msg" style={{ maxHeight: 120, overflow: "auto" }}>{i.text || "(no text)"}</div>
                  <div className="note">Rules: {i.flag_ids || "none"}</div>
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="btn small ghost" onClick={() => mark(i.id, "confirmed_fp")}>Confirm wrong warning</button>
                    <button className="btn small ghost" onClick={() => mark(i.id, "rejected")}>It really was a scam</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
