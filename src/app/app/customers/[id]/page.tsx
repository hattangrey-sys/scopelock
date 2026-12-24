import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Figure, PageHead, Section, Status } from "@/components/bits";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { day, docNumber, money } from "@/lib/format";
import { loadBook } from "@/services/book";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Customer" };
export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { c, jobs, b } = await read(async (x) => ({ b: x.business, c: (await x.tx.select().from(schema.customers).where(eq(schema.customers.id, id)))[0], jobs: (await loadBook(x)).filter((f) => f.customer.id === id) }));
  if (!c) notFound();
  const t = (pick: (f: (typeof jobs)[number]) => number) => jobs.reduce((s, f) => s + pick(f), 0), m = (n: number) => money(n, b);
  const v = { name: c.name, phone: c.phone ?? "", email: c.email ?? "", address: c.address ?? "", city: c.city ?? "", region: c.region ?? "", postalCode: c.postalCode ?? "", notes: c.notes ?? "" };
  const invoices = jobs.flatMap((f) => f.invoices.map((i) => ({ i, f })));
  return (
    <div>
      <PageHead back={{ href: "/app/customers", label: "Customers" }} title={c.name} sub={<span className="flex flex-wrap gap-x-4">{c.phone ? <a className="link" href={`tel:${c.phone}`}>{c.phone}</a> : null}{c.email ? <a className="link" href={`mailto:${c.email}`}>{c.email}</a> : null}<span className="text-muted">{[c.address, c.city, c.region, c.postalCode].filter(Boolean).join(", ")}</span></span>}>
        <CustomerForm id={id} initial={v} label="Edit" className="btn btn-line" /><Link className="btn btn-lime" href={`/app/jobs/new?customer=${id}`}>New quote</Link></PageHead>
      <div className="mb-10 grid grid-cols-2 gap-6 border-y py-5 sm:grid-cols-4"><Figure label="Agreed work" value={m(t((f) => f.contractCents))} /><Figure label="Received" value={m(t((f) => f.receivedCents))} /><Figure label="Owing" value={m(t((f) => f.owingCents))} /><Figure label="Extra work approved" value={m(t((f) => f.protectedCents))} tone="lime" /></div>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Jobs">{jobs.length ? <div className="rows border-y">{jobs.map((f) => <Link key={f.job.id} href={`/app/jobs/${f.job.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="min-w-0"><span className="block truncate font-medium">{f.job.name}</span><span className="text-sm text-muted">{docNumber("job", f.job.number)}, {day(f.job.createdAt, b)}</span></span><Status is={f.job.status} /></Link>)}</div> : <p className="text-muted">No jobs yet.</p>}</Section>
        <Section title="Invoices">{invoices.length ? <div className="rows border-y">{invoices.map(({ i }) => <Link key={i.id} href={`/app/invoices/${i.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-raised/50"><span className="font-medium">{docNumber("invoice", i.number)}</span><span className="flex items-center gap-3"><Status is={i.state} />{m(i.totalCents)}</span></Link>)}</div> : <p className="text-muted">No invoices yet.</p>}</Section>
      </div>
      {c.notes ? <Section title="Notes" className="mt-10"><p className="max-w-2xl whitespace-pre-line text-soft">{c.notes}</p></Section> : null}
    </div>
  );
}
