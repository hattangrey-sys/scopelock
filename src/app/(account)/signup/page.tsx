import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SignUp } from "../forms";
export const metadata: Metadata = { title: "Create your account" };
export default async function Page() { const s = await getSession(); if (s && !s.business.isDemo) redirect("/app"); return <SignUp />; }
