import Link from "next/link";
export default function NotFound() {
  return <div className="mx-auto max-w-md px-4 py-28 text-center"><h1>We couldn&apos;t find that</h1><p className="mt-3 text-soft">It may have been removed.</p><Link href="/" className="btn btn-lime mt-6">Go to the home page</Link></div>;
}
