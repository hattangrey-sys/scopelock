import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead } from "@/components/bits";
import { CheckForm } from "@/components/check";
import { read } from "@/lib/ctx";
import { loadBook } from "@/services/book";

export const metadata: Metadata = { title: "Check a request" };
export default async function Check() {
  const { jobs, locale } = await read(async (c) => ({ jobs: (await loadBook(c)).filter((f) => ["approved", "in_progress"].includes(f.job.status)), locale: c.business.locale }));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead title="Did they ask for more?" sub="ScopeLock compares it with what you both agreed and shows you the lines it relied on. You decide what happens next." />
      {jobs.length ? <CheckForm locale={locale} jobs={jobs.map((f) => ({ id: f.job.id, name: f.job.name, customer: f.customer.name }))} />
        : <Empty title="No approved jobs yet" action={<Link className="btn btn-lime" href="/app/jobs/new">Start a quote</Link>}>Requests are compared with an approved quote. Once a customer approves one, you can check anything they ask for here.</Empty>}
    </div>
  );
}
