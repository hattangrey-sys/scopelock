import type { Metadata } from "next";
import { PageHead } from "@/components/bits";
import { claudeConfigured } from "@/lib/ai/claude";
import { read } from "@/lib/ctx";
import { SUGGESTIONS } from "@/services/assistant";
import { Chat } from "./chat";

export const metadata: Metadata = { title: "Assistant" };
export default async function Page() {
  const locale = await read(async (c) => c.business.locale);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title="Ask about your business" sub="Answers come from your own records. It can look things up and open the right form, but it never sends or changes anything itself." />
      <Chat suggestions={SUGGESTIONS} locale={locale} note={claudeConfigured() ? "Questions, with the records needed to answer them, are sent to Claude, made by Anthropic." : "Claude isn't connected on this server, so the built-in assistant answers. It handles common questions like these."} />
    </div>
  );
}
