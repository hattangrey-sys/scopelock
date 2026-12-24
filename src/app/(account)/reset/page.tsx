import type { Metadata } from "next";
import { Reset } from "../forms";
export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) { return <Reset token={String((await searchParams).token ?? "")} />; }
