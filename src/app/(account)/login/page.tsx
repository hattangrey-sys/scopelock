import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { LogIn } from "../forms";
export const metadata: Metadata = { title: "Log in" };
export default async function Page() { if (await getSession()) redirect("/app"); return <LogIn demo={process.env.DEMO_ENABLED === "true"} />; }
