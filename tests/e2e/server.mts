/** Starts the production build twice on a fresh database: normally, and with a Claude connection that always fails. Run `npm run build` first. */
import { spawn } from "node:child_process";
import pg from "pg";
import { runMigrations } from "../../scripts/migrate.ts";

const owner = process.env.E2E_MIGRATION_DATABASE_URL ?? "postgres://scopelock_owner:dev_owner_pw@localhost:5432/scopelock_e2e_test";
const app = process.env.E2E_DATABASE_URL ?? "postgres://scopelock_app:dev_app_pw@localhost:5432/scopelock_e2e_test";
if (!new URL(owner).pathname.endsWith("_test")) throw new Error("Refusing to reset a database whose name doesn't end in _test");
const pool = new pg.Pool({ connectionString: owner });
await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
await pool.end();
await runMigrations(owner, app);

const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("ANTHROPIC_")));
const start = (port: number, extra: Record<string, string>) => spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  stdio: "inherit", env: { ...clean, DATABASE_URL: app, APP_SECRET: "e2e-secret-e2e-secret-e2e-secret-12345", APP_URL: `http://localhost:${port}`, DEMO_ENABLED: "true", BILLING_ENFORCED: "false", ANTHROPIC_API_KEY: "", RESEND_API_KEY: "", ...extra } as unknown as NodeJS.ProcessEnv });
const kids = [start(3100, {}), start(3101, { ANTHROPIC_API_KEY: "not-a-real-key", ANTHROPIC_BASE_URL: "http://127.0.0.1:9" })];
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { kids.forEach((k) => k.kill()); process.exit(0); });
