"use client";
import { BookOpen, CalendarDays, ChartNoAxesColumn, CreditCard, FileText, Hammer, House, Images, LogOut, Menu, MessageSquareText, ScanSearch, Settings, Sun, Users, Moon } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { logOut, setTheme } from "@/app/(account)/actions";
import { Wordmark } from "./bits";
import { cx, Sheet } from "./ui";

const NAV = [
  ["/app", "Today", House], ["/app/jobs", "Jobs", Hammer], ["/app/customers", "Customers", Users], ["/app/invoices", "Invoices", FileText], ["/app/calendar", "Calendar", CalendarDays],
  ["/app/vault", "Proof Vault", Images], ["/app/prices", "Price book", BookOpen], ["/app/insights", "Insights", ChartNoAxesColumn], ["/app/assistant", "Assistant", MessageSquareText],
] as const;
const FOOT = [["/app/settings", "Settings", Settings], ["/app/billing", "Plan", CreditCard]] as const;

function useTheme(initial: string) {
  const [theme, set] = useState(initial);
  return { theme, flip: () => { const next = theme === "sun" ? "dark" : "sun"; set(next); document.documentElement.dataset.theme = next; void setTheme(next); } };
}

/**
 * Where a tapped link is heading, until that page is on screen. The current page stays put meanwhile, because a placeholder
 * would be held for at least 300 ms even when the page is ready in 80. A slow connection gets the bar at the top instead.
 */
function useGoing() {
  const here = `${usePathname()}?${useSearchParams()}`, [going, setGoing] = useState<{ to: string; from: string } | null>(null);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a?.href || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || !u.pathname.startsWith("/app") || (u.pathname === location.pathname && u.search === location.search)) return;
      setGoing({ to: u.pathname, from: `${location.pathname}?${new URLSearchParams(location.search)}` });
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);
  // If the page never arrives, stop claiming that it will.
  useEffect(() => { if (!going) return; const t = setTimeout(() => setGoing(null), 20_000); return () => clearTimeout(t); }, [going]);
  return going && going.from === here ? going.to : null;
}

export function Shell({ children, business, user, demo, theme: initial }: { children: React.ReactNode; business: string; user: string; demo: boolean; theme: string }) {
  const at = usePathname(), going = useGoing(), path = going ?? at, [more, setMore] = useState(false);
  const { theme, flip } = useTheme(initial);
  useEffect(() => setMore(false), [path]);
  const on = (href: string) => (href === "/app" ? path === "/app" : path.startsWith(href));
  const item = (href: string, label: string, Icon: typeof House) => (
    <Link key={href} href={href} aria-current={on(href) ? "page" : undefined} className={cx("flex min-h-11 items-center gap-3 rounded-lg px-3 text-[0.94rem] font-medium transition-colors", on(href) ? "bg-raised text-ink" : "text-soft hover:bg-raised/60 hover:text-ink")}>
      <Icon size={18} strokeWidth={2} className={on(href) ? "text-lime-text" : "text-muted"} aria-hidden />{label}
    </Link>);
  const tools = (
    <>
      <button onClick={flip} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-[0.94rem] font-medium text-soft hover:bg-raised/60 hover:text-ink">{theme === "sun" ? <Moon size={18} className="text-muted" aria-hidden /> : <Sun size={18} className="text-muted" aria-hidden />}{theme === "sun" ? "Dark screen" : "Sunlight screen"}</button>
      <form action={logOut}><button className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-[0.94rem] font-medium text-soft hover:bg-raised/60 hover:text-ink"><LogOut size={18} className="text-muted" aria-hidden />{demo ? "Leave the demo" : "Log out"}</button></form>
    </>);
  const tab = (href: string, label: string, Icon: typeof House) => (
    <Link href={href} aria-current={on(href) ? "page" : undefined} className={cx("flex flex-col items-center justify-center gap-1 text-[0.72rem] font-medium", on(href) ? "text-ink" : "text-muted")}><Icon size={21} className={on(href) ? "text-lime-text" : undefined} aria-hidden />{label}</Link>);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_1fr]">
      {going ? <div role="status" className="going"><span className="sr-only">Loading</span></div> : null}
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-lime focus:px-4 focus:py-2 focus:text-lime-ink">Skip to content</a>
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r bg-well px-3 py-5 lg:flex">
        <Link href="/app" className="px-3"><Wordmark /></Link>
        <Link href="/app/check" className="btn btn-lime mt-6"><ScanSearch size={18} aria-hidden />Check a request</Link>
        <nav aria-label="Main" className="mt-5 flex flex-1 flex-col gap-0.5 overflow-y-auto">{NAV.map(([h, l, I]) => item(h, l, I))}</nav>
        <div className="mt-3 border-t pt-3">{FOOT.map(([h, l, I]) => item(h, l, I))}{tools}
          <div className="mt-2 truncate px-3 text-[0.82rem] text-muted" title={business}>{business}<br />{user}</div></div>
      </aside>
      <div className="flex min-w-0 flex-col">
        {demo ? <div className="no-print border-b bg-amber-wash px-4 py-2 text-center text-[0.86rem] text-amber-text">Demo workspace. Every person and number here is invented, and it&apos;s deleted after 24 hours. <Link href="/signup" className="font-semibold underline underline-offset-4">Start your own</Link></div> : null}
        <header className="no-print flex items-center justify-between border-b bg-well px-4 py-3 lg:hidden"><Link href="/app"><Wordmark /></Link><button aria-label={theme === "sun" ? "Use the dark screen" : "Use the sunlight screen"} onClick={flip} className="grid size-11 place-items-center rounded-lg text-soft">{theme === "sun" ? <Moon size={20} /> : <Sun size={20} />}</button></header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-32 sm:px-6 lg:px-10 lg:pt-9 lg:pb-16">{children}</main>
      </div>
      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-40 grid h-[4.6rem] grid-cols-5 border-t bg-well pb-[env(safe-area-inset-bottom)] lg:hidden">
        {tab("/app", "Today", House)}{tab("/app/jobs", "Jobs", Hammer)}
        <Link href="/app/check" className="flex flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold"><span className="grid h-9 w-14 place-items-center rounded-lg bg-lime text-lime-ink"><ScanSearch size={21} aria-hidden /></span>Check</Link>
        {tab("/app/invoices", "Invoices", FileText)}
        <button onClick={() => setMore(true)} className="flex flex-col items-center justify-center gap-1 text-[0.72rem] font-medium text-muted"><Menu size={21} aria-hidden />More</button>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title={business}><nav aria-label="More" className="-mx-2 -my-2 grid gap-0.5">{[...NAV.filter(([h]) => !["/app", "/app/jobs", "/app/invoices"].includes(h)), ...FOOT].map(([h, l, I]) => item(h, l, I))}<div className="mt-1 border-t pt-1">{tools}</div></nav></Sheet>
    </div>
  );
}
