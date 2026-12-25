import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Empty, PageHead } from "@/components/bits";
import { CheckForm } from "@/components/check";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { loadBook } from "@/services/book";

export const metadata: Metadata = { title: "Check a request" };
export default async function Check({ searchParams }: { searchParams: Promise<{ job?: string; comment?: string }> }) {
  const q = await searchParams, id = z.uuid().safeParse(q.comment).data;
  const { jobs, locale, from } = await read(async (c) => ({
    jobs: (await loadBook(c)).filter((f) => ["approved", "in_progress"].includes(f.job.status) || (f.job.id === q.job && f.quote.status === "approved")), locale: c.business.locale,
    from: id ? (await c.tx.select().from(schema.approvals).where(and(eq(schema.approvals.id, id), eq(schema.approvals.action, "commented"))))[0] : undefined,
  }));
  const job = jobs.find((f) => f.job.id === (from?.jobId ?? q.job));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead title={from && job ? `${from.signerName ?? job.customer.name} wrote to you` : "Did they ask for more?"} sub={from && job ? `About ${job.job.name}. Check it against the agreement before you say yes to anything.` : "ScopeLock compares it with what you both agreed and shows you the lines it relied on. You decide what happens next."} />
      {jobs.length ? <CheckForm key={from?.id} locale={locale} jobId={from && job ? job.job.id : undefined} written={from && job ? from.comment ?? "" : undefined} jobs={[...jobs].sort((a, b) => Number(b === job) - Number(a === job)).map((f) => ({ id: f.job.id, name: f.job.name, customer: f.customer.name }))} />
        : <Empty title="No approved jobs yet" action={<Link className="btn btn-lime" href="/app/jobs/new">Start a quote</Link>}>Requests are compared with an approved quote. Once a customer approves one, you can check anything they ask for here.</Empty>}
    </div>
  );
}
