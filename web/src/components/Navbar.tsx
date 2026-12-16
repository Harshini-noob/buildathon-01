"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconActivity,
  IconClipboardCheck,
  IconMoon,
  IconPhone,
  IconPhoneCall,
  IconShieldCheck,
  IconSun,
  KavachLogo,
} from "./Icons";

const NAV_ITEMS = [
  { href: "/", label: "Analyzer", shortLabel: "Check", Icon: IconShieldCheck },
  { href: "/call", label: "Call Guard", shortLabel: "Calls", Icon: IconPhoneCall },
  { href: "/dashboard", label: "Live Dashboard", shortLabel: "Live", Icon: IconActivity },
  { href: "/review", label: "Review", shortLabel: "Review", Icon: IconClipboardCheck },
] as const;

export function NavbarInner() {
  const pathname = usePathname();
  const prevPath = useRef(pathname);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      setTheme(current);
      setScrolled(window.scrollY > 12);
    });
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    if (prevPath.current !== pathname) {
      prevPath.current = pathname;
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [pathname]);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("kavach-theme", next);
    } catch {}
  };

  return (
    <>
      <header className={`topbar${scrolled ? " scrolled" : ""}`}>
        <div className="wrap topbar-in">
          <Link href="/" className="brand" aria-label="Kavach home">
            <span className="brand-mark">
              <KavachLogo size={19} />
            </span>
            <span className="brand-text">
              <span className="brand-name">
                Kavach
                <span className="brand-hi" lang="hi">कवच</span>
              </span>
              <span className="brand-sub">UPI Scam Shield</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className="nav-link"
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="theme-btn"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <IconSun size={15} /> : <IconMoon size={15} />}
            </button>
            <a href="tel:1930" className="nav-helpline" aria-label="Call Cyber Fraud Helpline 1930">
              <IconPhone size={13} />
              <span>Helpline</span>
              <span className="tnum">1930</span>
            </a>
          </div>
        </div>
      </header>

      {/* Thumb-friendly native-style bottom tab bar for mobile viewports */}
      <nav className="mobile-dock" aria-label="Mobile navigation">
        {NAV_ITEMS.map(({ href, shortLabel, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className="dock-link"
              aria-current={active ? "page" : undefined}
            >
              <span className="dock-icon">
                <Icon size={18} />
              </span>
              <span className="dock-label">{shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export function NavbarFallback() {
  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-in">
          <Link href="/" className="brand" aria-label="Kavach home">
            <span className="brand-mark">
              <KavachLogo size={19} />
            </span>
            <span className="brand-text">
              <span className="brand-name">
                Kavach
                <span className="brand-hi" lang="hi">कवच</span>
              </span>
              <span className="brand-sub">UPI Scam Shield</span>
            </span>
          </Link>
          <nav className="nav-links" aria-label="Primary">
            {NAV_ITEMS.map(({ href, label, Icon }) => (
              <Link key={href} href={href} className="nav-link">
                <Icon size={15} />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
          <div className="nav-actions">
            <span className="theme-btn" aria-hidden="true">
              <IconMoon size={15} />
            </span>
            <a href="tel:1930" className="nav-helpline" aria-label="Call Cyber Fraud Helpline 1930">
              <IconPhone size={13} />
              <span>Helpline</span>
              <span className="tnum">1930</span>
            </a>
          </div>
        </div>
      </header>
      <nav className="mobile-dock" aria-label="Mobile navigation">
        {NAV_ITEMS.map(({ href, shortLabel, Icon }) => (
          <Link key={href} href={href} className="dock-link">
            <span className="dock-icon">
              <Icon size={18} />
            </span>
            <span className="dock-label">{shortLabel}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
