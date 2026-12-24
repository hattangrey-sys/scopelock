import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

export const claudeConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
/** Claude Opus 5.6 requires 30-day data retention by Anthropic; the privacy page says so. */
export const claudeModel = () => process.env.ANTHROPIC_MODEL || "claude-opus-5-6";

let client: Anthropic | undefined;
export function claude() {
  // Short timeout and one retry: someone is standing in a customer's hallway waiting for this.
  return (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 45_000, maxRetries: 1 }));
}
export const resetClaude = () => { client = undefined; };

export type Usage = { inputTokens: number; outputTokens: number };
export type Attachment = { mime: string; data: Buffer };

/** One structured request. Throws unless a complete, schema-valid answer came back. */
export async function askClaude<S extends z.ZodType>(opts: {
  system: string; prompt: string; schema: S; effort: "low" | "medium" | "high"; attachments?: Attachment[];
}): Promise<{ value: z.infer<S>; usage: Usage }> {
  const files: Anthropic.ContentBlockParam[] = (opts.attachments ?? []).map((a) =>
    a.mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: a.data.toString("base64") } }
      : { type: "image", source: { type: "base64", media_type: a.mime as "image/jpeg" | "image/png" | "image/webp", data: a.data.toString("base64") } });
  const res = await claude().messages.parse({
    model: claudeModel(),
    max_tokens: 16_000,
    system: opts.system,
    output_config: { format: zodOutputFormat(opts.schema), effort: opts.effort },
    messages: [{ role: "user", content: [...files, { type: "text", text: opts.prompt }] }],
  });
  if (res.stop_reason !== "end_turn" || !res.parsed_output) throw new Error(`No usable answer (${res.stop_reason})`);
  return { value: res.parsed_output as z.infer<S>, usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens } };
}

/** What went wrong, in words fit for a log. Never includes the prompt or the key. */
export function describeAiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Claude rejected the API key";
  if (e instanceof Anthropic.RateLimitError) return "Claude rate limit reached";
  if (e instanceof Anthropic.APIConnectionTimeoutError) return "Claude timed out";
  if (e instanceof Anthropic.APIConnectionError) return "Claude couldn't be reached";
  if (e instanceof Anthropic.APIError) return `Claude returned an error (${e.status})`;
  return e instanceof Error ? e.message.slice(0, 200) : "Unknown error";
}
