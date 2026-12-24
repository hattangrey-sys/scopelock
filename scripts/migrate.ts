import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

/** Creates the restricted runtime role from DATABASE_URL if needed, then applies migrations as the owner. */
export async function runMigrations(ownerUrl: string, appUrl: string) {
  const app = new URL(appUrl);
  if (decodeURIComponent(app.username) !== "scopelock_app") throw new Error("DATABASE_URL must use the role scopelock_app");
  const pool = new pg.Pool({ connectionString: ownerUrl, max: 1 });
  try {
    const { rows } = await pool.query("select 1 from pg_roles where rolname = 'scopelock_app'");
    const password = pg.escapeLiteral(decodeURIComponent(app.password));
    await pool.query(`${rows.length ? "alter" : "create"} role scopelock_app login password ${password} nosuperuser nobypassrls`.replace(rows.length ? " nosuperuser nobypassrls" : "\0", ""));
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const { MIGRATION_DATABASE_URL, DATABASE_URL } = process.env;
  if (!MIGRATION_DATABASE_URL || !DATABASE_URL) throw new Error("Set MIGRATION_DATABASE_URL and DATABASE_URL");
  runMigrations(MIGRATION_DATABASE_URL, DATABASE_URL).then(() => console.log("Migrations applied."));
}
