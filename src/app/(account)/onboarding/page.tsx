import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { Onboarding } from "./wizard";
export const metadata: Metadata = { title: "Set up your business" };
export default async function Page() {
  const { business: b, user } = await requireSession({ onboarding: true });
  return <Onboarding name={b.name} email={b.email ?? user.email} rates={b.rates} terms={b.terms} color={b.brandColor} logo={b.logoFileId} />;
}
