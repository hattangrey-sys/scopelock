export default function Loading() {
  return <div role="status" aria-busy="true" aria-label="Loading"><div className="skeleton h-8 w-52" /><div className="skeleton mt-8 h-36" /><div className="mt-6 grid gap-6 md:grid-cols-2"><div className="skeleton h-56" /><div className="skeleton h-56" /></div></div>;
}
