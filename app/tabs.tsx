"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Real accounts" },
  { href: "/overview", label: "Overview" },
  { href: "/s/ORB", label: "ORB" },
  { href: "/s/FVG", label: "FVG" },
  { href: "/s/TREND", label: "TREND" },
];

export default function Tabs() {
  const path = usePathname();
  return (
    <nav className="tabs">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href}
          className={`tab ${path === t.href ? "active" : ""}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
