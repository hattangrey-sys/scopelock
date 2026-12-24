import type { Metadata } from "next";
import { connection } from "next/server";
import { emailConfigured } from "@/lib/email";
import { Forgot } from "../forms";
export const metadata: Metadata = { title: "Reset your password" };
export default async function Page() { await connection(); return <Forgot ready={emailConfigured()} />; }
