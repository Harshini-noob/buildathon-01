"""Storage: Postgres (Neon) when DATABASE_URL is set, otherwise a local SQLite file.

Aggregation happens in Python over recent rows so the SQL stays the same on both.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import threading
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
DATABASE_URL = os.getenv("DATABASE_URL", "")
_lock = threading.Lock()

UPI_RE = re.compile(r"^[a-z0-9][a-z0-9.\-_]{1,63}@[a-z][a-z0-9]{1,24}$")


def normalise_identifier(raw: str) -> tuple[str, str] | None:
    s = (raw or "").strip().lower()
    if "@" in s:
        s = s.replace(" ", "")
        return (s, "upi") if UPI_RE.match(s) else None
    digits = re.sub(r"\D", "", s)
    if len(digits) >= 10 and digits[-10] in "6789":
        return digits[-10:], "phone"
    return None


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Store:
    def __init__(self) -> None:
        self.pg = bool(DATABASE_URL)
        if self.pg:
            import psycopg
            self._pg = psycopg
            self.conn = psycopg.connect(DATABASE_URL, autocommit=True)
        else:
            path = os.getenv("SQLITE_PATH", os.path.join(os.path.dirname(__file__), "..", "kavach.db"))
            self.conn = sqlite3.connect(path, check_same_thread=False)
        self._init()

    # -- plumbing ---------------------------------------------------------------
    def _sql(self, q: str) -> str:
        return q.replace("?", "%s") if self.pg else q

    def _exec(self, q: str, args: tuple = ()) -> list[tuple]:
        with _lock:
            for attempt in (1, 2):
                try:
                    cur = self.conn.cursor()
                    cur.execute(self._sql(q), args)
                    rows = cur.fetchall() if cur.description else []
                    if not self.pg:
                        self.conn.commit()
                    return rows
                except Exception:
                    if self.pg and attempt == 1:  # Neon closes idle connections: reconnect once
                        self.conn = self._pg.connect(DATABASE_URL, autocommit=True)
                        continue
                    raise
        return []

    def _init(self) -> None:
        pk = "SERIAL PRIMARY KEY" if self.pg else "INTEGER PRIMARY KEY AUTOINCREMENT"
        for q in (
            f"CREATE TABLE IF NOT EXISTS reports (id {pk}, identifier TEXT NOT NULL, kind TEXT NOT NULL, "
            "scam_type TEXT, note TEXT, reporter TEXT NOT NULL, created_at TEXT NOT NULL)",
            "CREATE INDEX IF NOT EXISTS reports_ident ON reports(identifier)",
            f"CREATE TABLE IF NOT EXISTS checks (id {pk}, score INTEGER, band TEXT, scam_type TEXT, "
            "input_kind TEXT, total_ms REAL, flag_ids TEXT, created_at TEXT NOT NULL)",
            f"CREATE TABLE IF NOT EXISTS feedback (id {pk}, input_text TEXT, score INTEGER, band TEXT, "
            "flag_ids TEXT, verdict TEXT, comment TEXT, status TEXT DEFAULT 'open', created_at TEXT NOT NULL)",
        ):
            self._exec(q)

    # -- community reports --------------------------------------------------------
    def add_report(self, identifier: str, kind: str, scam_type: str, note: str, device: str) -> dict:
        reporter = hashlib.sha256(("kavach:" + device).encode()).hexdigest()[:16]
        since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        recent = self._exec("SELECT COUNT(*) FROM reports WHERE reporter = ? AND created_at > ?", (reporter, since))
        if recent and recent[0][0] >= 20:
            return {"ok": False, "error": "Too many reports from this device in the last hour."}
        dup = self._exec("SELECT COUNT(*) FROM reports WHERE reporter = ? AND identifier = ?", (reporter, identifier))
        if dup and dup[0][0]:
            return {"ok": True, "duplicate": True, **self.lookup([identifier]).get(identifier, {})}
        self._exec("INSERT INTO reports (identifier, kind, scam_type, note, reporter, created_at) VALUES (?,?,?,?,?,?)",
                   (identifier, kind, scam_type[:60], note[:300], reporter, _now()))
        return {"ok": True, "duplicate": False, **self.lookup([identifier]).get(identifier, {})}

    def lookup(self, identifiers: list[str]) -> dict[str, dict]:
        if not identifiers:
            return {}
        marks = ",".join("?" * len(identifiers))
        rows = self._exec(f"SELECT identifier, COUNT(DISTINCT reporter), MAX(created_at) FROM reports "
                          f"WHERE identifier IN ({marks}) GROUP BY identifier", tuple(identifiers))
        return {r[0]: {"reporters": int(r[1]), "last": r[2]} for r in rows}

    # -- checks + feedback ----------------------------------------------------------
    def log_check(self, result: dict, input_kind: str) -> None:
        self._exec("INSERT INTO checks (score, band, scam_type, input_kind, total_ms, flag_ids, created_at) "
                   "VALUES (?,?,?,?,?,?,?)",
                   (result["score"], result["band"], result.get("scam_type") or "", input_kind,
                    result["timings_ms"].get("total", 0), ",".join(f["id"] for f in result["flags"]), _now()))

    def add_feedback(self, text: str, score: int, band: str, flag_ids: list[str], verdict: str, comment: str) -> None:
        self._exec("INSERT INTO feedback (input_text, score, band, flag_ids, verdict, comment, created_at) "
                   "VALUES (?,?,?,?,?,?,?)", (text[:2000], score, band, ",".join(flag_ids), verdict, comment[:500], _now()))

    def feedback_list(self) -> list[dict]:
        rows = self._exec("SELECT id, input_text, score, band, flag_ids, verdict, comment, status, created_at "
                          "FROM feedback ORDER BY id DESC LIMIT 200")
        keys = ["id", "text", "score", "band", "flag_ids", "verdict", "comment", "status", "created_at"]
        return [dict(zip(keys, r)) for r in rows]

    def set_feedback_status(self, fid: int, status: str) -> None:
        self._exec("UPDATE feedback SET status = ? WHERE id = ?", (status, fid))

    # -- dashboard ---------------------------------------------------------------------
    def stats(self) -> dict:
        now = datetime.now(timezone.utc)
        today_ist = now.astimezone(IST).date()
        reps = self._exec("SELECT identifier, kind, scam_type, reporter, created_at FROM reports ORDER BY id DESC LIMIT 5000")
        checks = self._exec("SELECT score, band, scam_type, input_kind, total_ms, flag_ids, created_at FROM checks "
                            "ORDER BY id DESC LIMIT 5000")

        def ist_day(ts: str):
            return datetime.fromisoformat(ts).astimezone(IST).date()

        first_seen: dict[str, str] = {}
        reporters: dict[str, set] = {}
        kinds: dict[str, str] = {}
        types: dict[str, int] = {}
        for ident, kind, st, rep, ts in reps:
            first_seen[ident] = min(first_seen.get(ident, ts), ts)
            reporters.setdefault(ident, set()).add(rep)
            kinds[ident] = kind
            if st:
                types[st] = types.get(st, 0) + 1
        for score, band, st, *_ in checks:
            if band == "red" and st:
                types[st] = types.get(st, 0) + 1

        new_today = sorted(
            ({"identifier": i, "kind": kinds[i], "reporters": len(reporters[i]), "first": first_seen[i]}
             for i in first_seen if ist_day(first_seen[i]) == today_ist), key=lambda x: x["first"], reverse=True)[:15]
        top = sorted(({"identifier": i, "kind": kinds[i], "reporters": len(r), "flagged": len(r) >= 3}
                      for i, r in reporters.items()), key=lambda x: -x["reporters"])[:10]

        today_checks = [c for c in checks if ist_day(c[6]) == today_ist]
        ms = sorted(c[4] for c in checks[:1000] if c[4] is not None)
        p = lambda q: round(ms[min(len(ms) - 1, int(q * len(ms)))], 1) if ms else None
        rule_hits: dict[str, int] = {}
        for c in checks[:2000]:
            for fid in filter(None, (c[5] or "").split(",")):
                rule_hits[fid] = rule_hits.get(fid, 0) + 1
        hourly: dict[int, int] = {}
        for c in today_checks:
            h = datetime.fromisoformat(c[6]).astimezone(IST).hour
            hourly[h] = hourly.get(h, 0) + 1
        return {
            "top_types": sorted(({"type": k, "count": v} for k, v in types.items()), key=lambda x: -x["count"])[:8],
            "new_today": new_today,
            "most_reported": top,
            "checks_today": len(today_checks),
            "red_today": sum(1 for c in today_checks if c[1] == "red"),
            "reports_total": len(reps),
            "latency_ms": {"p50": p(0.5), "p95": p(0.95)},
            "rule_hits": rule_hits,
            "hourly": hourly,
            "generated_at": now.isoformat(),
        }


_store: Store | None = None


def get_store() -> Store:
    global _store
    if _store is None:
        _store = Store()
    return _store
