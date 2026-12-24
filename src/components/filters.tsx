"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cx } from "./ui";

/** Filters live in the address, so a filtered list can be bookmarked and the back button works. */
export function Filters({ options, value, q, placeholder }: { options?: [string, string][]; value?: string; q?: string; placeholder?: string }) {
  const path = usePathname(), router = useRouter(), [text, setText] = useState(q ?? ""), first = useRef(true);
  const url = (show: string | undefined, s: string) => { const p = new URLSearchParams(); if (show && show !== options?.[0]?.[0]) p.set("show", show); if (s.trim()) p.set("q", s.trim()); return `${path}${p.size ? `?${p}` : ""}`; };
  useEffect(() => { if (first.current) { first.current = false; return; } const t = setTimeout(() => router.replace(url(value, text), { scroll: false }), 250); return () => clearTimeout(t); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {options ? <nav aria-label="Filter" className="no-bar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">{options.map(([v, l]) => <Link key={v} href={url(v, text)} aria-current={v === value ? "page" : undefined} className={cx("flex min-h-10 items-center rounded-lg px-3.5 text-sm font-medium whitespace-nowrap", v === value ? "bg-raised text-ink" : "text-muted hover:text-ink")}>{l}</Link>)}</nav> : null}
      {placeholder ? <label className="relative w-full sm:ml-auto sm:w-64"><Search size={16} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" /><input type="search" aria-label={placeholder} placeholder={placeholder} className="field pl-9" value={text} onChange={(e) => setText(e.target.value)} /></label> : null}
    </div>
  );
}
