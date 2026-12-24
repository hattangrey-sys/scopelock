import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead } from "@/components/bits";
import { Filters } from "@/components/filters";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { money, plural } from "@/lib/format";
import { loadBook } from "@/services/book";
import { CustomerForm } from "./customer-form";

export const metadata: Metadata = { title: "Customers" };
export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const p = await searchParams, q = (p.q ?? "").toLowerCase();
  const { rows, book, b } = await read(async (c) => ({ b: c.business, book: await loadBook(c), rows: await c.tx.select().from(schema.customers).orderBy(schema.customers.name) }));
  const list = rows.filter((c) => [c.name, c.phone, c.email, c.address, c.city].join(" ").toLowerCase().includes(q));
  return (
    <div>
      <PageHead title="Customers"><CustomerForm id={null} label="New customer" className="btn btn-lime" /></PageHead>
      {rows.length ? <Filters q={p.q} placeholder="Search customers" /> : null}
      {list.length ? <div className="rows border-y">{list.map((c) => {
        const mine = book.filter((f) => f.customer.id === c.id), owes = mine.reduce((t, f) => t + f.owingCents, 0);
        return <Link key={c.id} href={`/app/customers/${c.id}`} className="flex items-center justify-between gap-5 py-4 hover:bg-raised/50"><span className="min-w-0"><span className="block truncate font-semibold">{c.name}</span><span className="block truncate text-sm text-muted">{[plural(mine.length, "job"), c.phone, c.city].filter(Boolean).join(", ")}</span></span><span className="text-right">{owes ? <><span className="block font-medium">{money(owes, b)}</span><span className="text-sm text-muted">owing</span></> : null}</span></Link>;
      })}</div> : <Empty title={q ? `No customer matches “${p.q}”` : "No customers yet"}>{q ? "Try part of a name, phone number or address." : "Add one here, or while you're writing a quote."}</Empty>}
    </div>
  );
}
