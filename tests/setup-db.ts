import pg from "pg";
import { runMigrations } from "../scripts/migrate";

/** Rebuilds the test database from the real migrations, so the tests cover them too. */
export default async function setup() {
  const owner = process.env.TEST_MIGRATION_DATABASE_URL ?? "postgres://scopelock_owner:dev_owner_pw@localhost:5432/scopelock_test";
  const app = process.env.TEST_DATABASE_URL ?? "postgres://scopelock_app:dev_app_pw@localhost:5432/scopelock_test";
  if (!new URL(owner).pathname.endsWith("_test")) throw new Error("Refusing to reset a database whose name doesn't end in _test");
  const pool = new pg.Pool({ connectionString: owner });
  await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await pool.end();
  await runMigrations(owner, app);
}
