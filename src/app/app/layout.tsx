import { cookies } from "next/headers";
import { Shell } from "@/components/shell";
import { requireSession } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  return <Shell business={s.business.name} user={s.user.name} demo={s.business.isDemo} theme={(await cookies()).get("theme")?.value === "sun" ? "sun" : "dark"}>{children}</Shell>;
}
