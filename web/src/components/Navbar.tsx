"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconActivity, IconClipboardCheck, IconPhone, IconPhoneCall, IconShieldCheck, KavachLogo } from "./Icons";

const NAV_ITEMS = [
  { href: "/", label: "Analyzer", shortLabel: "Check", Icon: IconShieldCheck },
  { href: "/call", label: "Call Guard", shortLabel: "Calls", Icon: IconPhoneCall },
  { href: "/dashboard", label: "Live Dashboard", shortLabel: "Live", Icon: IconActivity },
  { href: "/review", label: "Review", shortLabel: "Review", Icon: IconClipboardCheck },
] as const;

export function NavbarInner() {
  const pathname = usePathname();
  const prevPath = useRef(pathname);
  useEffect(() => {
    if (prevPath.current !== pathname) {
      prevPath.current = pathname;
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [pathname]);
  return (
    <header className="topbar">
      <div className="wrap topbar-in">
        <Link href="/" className="brand" aria-label="Kavach home">
          <span className="brand-mark">
            <KavachLogo size={20} />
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
          {NAV_ITEMS.map(({ href, label, shortLabel, Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className="nav-link"
                aria-current={active ? "page" : undefined}
              >
                <Icon size={16} />
                <span className="nav-label-full">{label}</span>
                <span className="nav-label-short">{shortLabel}</span>
              </Link>
            );
          })}
        </nav>
        <a href="tel:1930" className="nav-helpline" aria-label="Call Cyber Fraud Helpline 1930">
          <IconPhone size={14} />
          <span>Helpline</span>
          <span className="tnum">1930</span>
        </a>
      </div>
    </header>
  );
}

export function NavbarFallback() {
  return (
    <header className="topbar">
      <div className="wrap topbar-in">
        <Link href="/" className="brand" aria-label="Kavach home">
          <span className="brand-mark">
            <KavachLogo size={20} />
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
          {NAV_ITEMS.map(({ href, label, shortLabel, Icon }) => (
            <Link key={href} href={href} className="nav-link">
              <Icon size={16} />
              <span className="nav-label-full">{label}</span>
              <span className="nav-label-short">{shortLabel}</span>
            </Link>
          ))}
        </nav>
        <a href="tel:1930" className="nav-helpline" aria-label="Call Cyber Fraud Helpline 1930">
          <IconPhone size={14} />
          <span>Helpline</span>
          <span className="tnum">1930</span>
        </a>
      </div>
    </header>
  );
}
