export const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export type Evidence = { text: string; start: number; end: number };
export type Flag = {
  id: string; category: string; weight: number; points?: number; floor?: number;
  en: string; hi: string; evidence: Evidence[]; source: "rule" | "firewall" | "handle" | "community" | "ai";
};
export type Payment = { source: string; kind: string; direction: string; pa: string; pn: string; am: number | null; tn: string };
export type Result = {
  score: number; band: "red" | "amber" | "green";
  scam_type: string | null; scam_type_key: string | null;
  headline: { en: string; hi: string }; title: { en: string; hi: string }; action: { en: string; hi: string };
  flags: Flag[]; payments: Payment[]; qr_other: string[];
  model: { prob: number; top_features: string[] } | null;
  timings_ms: Record<string, number>; text: string;
  ocr?: { text: string; ms: number; low_confidence: boolean; error: string | null; avg_conf?: number };
};
export type AiOut = { available: boolean; flags: Flag[]; overall?: string; dropped?: number; note?: string; ms?: number; model?: string };

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = `Server error ${r.status}`;
    try { const b = await r.json(); if (b?.detail) msg = typeof b.detail === "string" ? b.detail : msg; } catch {}
    throw new Error(msg);
  }
  return r.json() as Promise<T>;
}

export async function analyzeText(body: { text?: string; qr?: string[]; upi?: Record<string, unknown> | null; input_kind?: string }) {
  return j<Result>(await fetch(`${API}/analyze`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}

export async function analyzeImage(file: Blob, qr: string[], text = "") {
  const fd = new FormData();
  fd.append("image", file, "upload.jpg");
  fd.append("qr", JSON.stringify(qr));
  fd.append("text", text);
  return j<Result>(await fetch(`${API}/analyze/image`, { method: "POST", body: fd }));
}

export async function askAi(text: string, ruleFlagIds: string[], imageB64?: string, mediaType?: string) {
  return j<AiOut>(await fetch(`${API}/ai`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, rule_flag_ids: ruleFlagIds, image_b64: imageB64 || null, media_type: mediaType || "image/jpeg" }),
  }));
}

export function deviceId(): string {
  try {
    let id = localStorage.getItem("kavach-device");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("kavach-device", id); }
    return id;
  } catch { return "anon-" + Math.random().toString(36).slice(2, 12); }
}

export async function report(identifier: string, scam_type: string, note: string) {
  return j<{ identifier: string; reporters: number; duplicate: boolean }>(await fetch(`${API}/report`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier, scam_type, note, device: deviceId() }),
  }));
}

export async function sendFeedback(r: Result, verdict: "safe" | "scam", comment = "") {
  return j(await fetch(`${API}/feedback`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: r.text, score: r.score, band: r.band, flag_ids: r.flags.map((f) => f.id), verdict, comment }),
  }));
}

export const get = async <T,>(path: string) => j<T>(await fetch(`${API}${path}`, { cache: "no-store" }));
