"use client";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Shows "Install app" when the browser can install Kavach, and a short hint on iPhone. Hidden once installed. */
export function InstallButton() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) { setInstalled(true); return; }
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!evt && !ios)) return null;

  return (
    <div className="install">
      <div>
        <b>Install Kavach on your phone</b>
        <span className="muted"> · <span lang="hi">फ़ोन में ऐप की तरह रखें</span>. Works like an app, and appears in the share menu for SMS and links.</span>
      </div>
      {evt ? (
        <button className="btn small navy" onClick={async () => {
          await evt.prompt();
          const { outcome } = await evt.userChoice;
          if (outcome === "accepted") setInstalled(true);
          setEvt(null);
        }}>Install app</button>
      ) : (
        <>
          <button className="btn small ghost" onClick={() => setHint((h) => !h)} aria-expanded={hint}>How to install</button>
          {hint && <p className="note" style={{ flexBasis: "100%" }}>In Safari, tap the <b>Share</b> button, then <b>Add to Home Screen</b>.</p>}
        </>
      )}
    </div>
  );
}
