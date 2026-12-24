import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { scopelockPool?: pg.Pool };

function pool() {
  if (!globalForDb.scopelockPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.scopelockPool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000 });
  }
  return globalForDb.scopelockPool;
}

/**
 * Only for tables that exist before a tenant is known (users, sessions, password_resets, rate_limits).
 * On this connection every tenant table looks empty, because no tenant is set.
 */
export const authDb = (): NodePgDatabase<typeof schema> => drizzle(pool(), { schema });

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];
export type Scope = { businessId?: string; userId?: string; jobId?: string };

/** The only way to reach tenant data. Settings are transaction-local, so pooled connections can't leak them. */
export function withScope<T>(scope: Scope, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return authDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${scope.businessId ?? ""}, true),
      set_config('app.user_id', ${scope.userId ?? ""}, true), set_config('app.job_id', ${scope.jobId ?? ""}, true)`);
    return fn(tx);
  });
}

export const closePool = async () => {
  await globalForDb.scopelockPool?.end();
  globalForDb.scopelockPool = undefined;
};

export { schema };
