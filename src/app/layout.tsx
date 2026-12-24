import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Toasts } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ScopeLock: get paid for the extra work", template: "%s | ScopeLock" },
  description: "ScopeLock compares what your customer asks for with what you agreed, and turns the extra work into an approved change order before you start.",
};
export const viewport: Viewport = { themeColor: "#0e1011", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function Root({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("theme")?.value === "sun" ? "sun" : "dark";
  return <html lang="en" data-theme={theme}><body><Toasts>{children}</Toasts></body></html>;
}
