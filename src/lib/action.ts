import "server-only";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { UserError } from "./errors";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function failure(e: unknown): { ok: false; error: string } {
  unstable_rethrow(e);
  if (e instanceof UserError) return { ok: false, error: e.message };
  // The person sees a plain message; the detail goes to the log, without the values they typed.
  const x = e as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  console.error("action failed", x.name, x.cause?.code ?? "", x.cause?.message ?? x.message?.split("\n")[0]);
  return { ok: false, error: "Something went wrong and nothing was saved. Please try again." };
}

/** Every server action is validated here, and returns an error message instead of throwing at the browser. */
export function action<S extends z.ZodType, T>(schema: S, fn: (input: z.output<S>) => Promise<T>) {
  return async (raw: z.input<S>): Promise<Result<T>> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check what you entered." };
    try {
      const data = await fn(parsed.data);
      // Sends the current screen's new data back with the answer, and stops Back from showing a page from before the change.
      refresh();
      return { ok: true, data };
    } catch (e) { return failure(e); }
  };
}
