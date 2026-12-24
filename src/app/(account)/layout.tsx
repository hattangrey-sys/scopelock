import Link from "next/link";
import { Wordmark } from "@/components/bits";
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-6"><header><Link href="/" aria-label="ScopeLock home"><Wordmark /></Link></header><main className="flex flex-1 flex-col justify-center py-10">{children}</main></div>;
}
