"use client";
import { useEffect, useState } from "react";
import { IconDownload, IconSmartphone } from "./Icons";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Shows "Install app" when the browser can install Kavach, and a short hint on iPhone. Hidden once installed. */
export function InstallButton() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const mobile = isIos || /android/i.test(ua);
    const raf = requestAnimationFrame(() => {
      if (standalone) setInstalled(true);
      else {
        setIos(isIos);
        setIsMobile(mobile);
      }
    });
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!evt && !ios)) return null;

  return (
    <div className="install-banner">
      <div className="install-banner-lead">
        <span className="install-icon"><IconSmartphone size={18} /></span>
        <div>
          <strong style={{ fontSize: 14 }}>
            {isMobile ? "Install Kavach on your phone" : "Install Kavach as an app"}
          </strong>
          <span className="muted" style={{ fontSize: 13 }}>
            {isMobile ? (
              <> · <span lang="hi">फ़ोन में ऐप की तरह रखें</span>. Works offline and appears in the Android share menu.</>
            ) : (
              <> · Quick launch from your desktop with offline shell support.</>
            )}
          </span>
        </div>
      </div>
      {evt ? (
        <button
          type="button"
          className="btn small navy"
          onClick={async () => {
            await evt.prompt();
            const { outcome } = await evt.userChoice;
            if (outcome === "accepted") setInstalled(true);
            setEvt(null);
          }}
        >
          <IconDownload size={15} /> Install app
        </button>
      ) : (
        <>
          <button type="button" className="btn small ghost" onClick={() => setHint((h) => !h)} aria-expanded={hint}>
            How to install
          </button>
          {hint && (
            <p className="note" style={{ flexBasis: "100%" }}>
              In Safari, tap the <strong>Share</strong> button, then choose <strong>Add to Home Screen</strong>.
            </p>
          )}
        </>
      )}
    </div>
  );
}
