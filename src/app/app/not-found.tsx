import Link from "next/link";
export default function NotFound() {
  return <div className="mx-auto max-w-md py-20 text-center"><h1>We couldn&apos;t find that</h1><p className="mt-3 text-soft">It may have been removed, or the link may belong to another account.</p><Link href="/app" className="btn btn-lime mt-6">Go to Today</Link></div>;
}
