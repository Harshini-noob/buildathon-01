"use client";
import jsQR from "jsqr";

/** Decode a QR code in the browser. Tries the full image, then a few crops (screenshots often
 * have the QR in one corner, which jsQR finds more reliably at a larger scale). */
export async function decodeQr(file: Blob): Promise<{ data: string | null; ms: number }> {
  const t0 = performance.now();
  const bmp = await createImageBitmap(file);
  const tries: [number, number, number, number][] = [
    [0, 0, bmp.width, bmp.height],
    [0, 0, bmp.width, bmp.height / 2],
    [0, bmp.height / 2, bmp.width, bmp.height / 2],
    [bmp.width / 4, bmp.height / 4, bmp.width / 2, bmp.height / 2],
  ];
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { data: null, ms: 0 };
  for (const [sx, sy, sw, sh] of tries) {
    const scale = Math.min(1, 1000 / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    if (code?.data) return { data: code.data, ms: Math.round(performance.now() - t0) };
  }
  return { data: null, ms: Math.round(performance.now() - t0) };
}

/** Shrink a photo before upload: phone screenshots can be 3 to 5 MB. */
export async function shrink(file: Blob, maxSide = 1280, quality = 0.82): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b || file), "image/jpeg", quality));
}

export async function toBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------- Voice ---------- */

export function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string, lang: "hi-IN" | "en-IN") {
  if (!canSpeak()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.92;
  const voices = synth.getVoices();
  const v = voices.find((x) => x.lang === lang) || voices.find((x) => x.lang.startsWith(lang.slice(0, 2)));
  if (v) u.voice = v;
  synth.speak(u);
  return true;
}

type SR = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void;
};

export function canListen() {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function listen(lang: "hi-IN" | "en-IN", onText: (t: string, final: boolean) => void, onEnd: (err?: string) => void) {
  const w = window as unknown as Record<string, new () => SR>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) { onEnd("Voice input is not supported in this browser"); return () => {}; }
  const r = new Ctor();
  r.lang = lang;
  r.interimResults = true;
  r.continuous = false;
  r.onresult = (e) => {
    let text = "";
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
    const last = e.results[e.results.length - 1] as unknown as { isFinal?: boolean };
    onText(text, Boolean(last?.isFinal));
  };
  r.onerror = (e) => onEnd(e.error === "not-allowed" ? "Microphone permission was denied" : `Voice input error: ${e.error}`);
  r.onend = () => onEnd();
  r.start();
  return () => r.stop();
}
