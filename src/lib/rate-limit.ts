import { sql } from "drizzle-orm";
import { authDb } from "@/db";
import { sha256 } from "./crypto";
import { UserError } from "./errors";

/** Fixed-window limiter in Postgres, so it holds across server instances. Keys are hashed: no raw IPs or emails stored. */
export async function rateLimit(name: string, subject: string, max: number, windowSeconds: number) {
  const { rows } = await authDb().execute<{ count: number }>(sql`
    insert into rate_limits (key, window_start, count)
    values (${`${name}:${sha256(subject).slice(0, 32)}`}, to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}), 1)
    on conflict (key, window_start) do update set count = rate_limits.count + 1 returning count`);
  if (rows[0].count > max) throw new UserError("Too many attempts. Wait a few minutes and try again.");
}
