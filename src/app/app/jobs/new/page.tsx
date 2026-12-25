import type { Metadata } from "next";
import { schema } from "@/db";
import { read } from "@/lib/ctx";
import { claudeConfigured } from "@/lib/ai/claude";
import { loadBook } from "@/services/book";
import { learn, suggestionsFor } from "@/services/learning";
import { NewJob } from "./new-job";

export const metadata: Metadata = { title: "New quote" };
export default async function Page({ searchParams }: { searchParams: Promise<{ describe?: string; customer?: string }> }) {
  const q = await searchParams;
  const { customers, b, history } = await read(async (c) => ({ b: c.business, history: learn(await loadBook(c)).flatMap(suggestionsFor), customers: await c.tx.select().from(schema.customers).orderBy(schema.customers.name) }));
  return <NewJob history={history} customers={customers.map((c) => ({ id: c.id, name: c.name, address: [c.address, c.city].filter(Boolean).join(", ") }))} fmt={{ locale: b.locale, currency: b.currency, timezone: b.timezone }} rates={b.rates} taxes={b.taxes} describe={String(q.describe ?? "").slice(0, 2000)} customerId={q.customer ?? ""} photosRead={claudeConfigured()} metric={b.units === "metric"} />;
}
