import Link from "next/link";
import { Wordmark } from "@/components/bits";
import { getSession } from "@/lib/auth";

export default async function Site({ children }: { children: React.ReactNode }) {
  const inside = await getSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4"><Link href="/" aria-label="ScopeLock home"><Wordmark /></Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2"><Link href="/#prices" className="btn btn-quiet hidden sm:inline-flex">Prices</Link>{inside ? <Link href="/app" className="btn btn-lime">Open ScopeLock</Link> : <><Link href="/login" className="btn btn-quiet px-3">Log in</Link><Link href="/signup" className="btn btn-line">Sign up</Link></>}</nav></header>
      <main className="flex-1">{children}</main>
      <footer className="border-t bg-well"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-8 text-sm text-muted"><span>ScopeLock. Built first for residential painters in Canada.</span><nav aria-label="Footer" className="flex gap-6"><Link href="/privacy" className="hover:text-ink">Privacy</Link><Link href="/login" className="hover:text-ink">Log in</Link></nav></div></footer>
    </div>
  );
}
