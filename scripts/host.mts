/**
 * Starts ScopeLock on a host that gives one database login, such as Render (see render.yaml).
 * It applies migrations as the owner, then starts the web server with the restricted login only.
 */
import { spawn } from "node:child_process";
import { runMigrations } from "./migrate.ts";

const { MIGRATION_DATABASE_URL: owner, APP_DB_PASSWORD: password, ...rest } = process.env;
if (!owner || !password) throw new Error("Set MIGRATION_DATABASE_URL and APP_DB_PASSWORD");
const app = new URL(owner);
app.username = "scopelock_app";
app.password = encodeURIComponent(password);
await runMigrations(owner, app.href);
console.log("Migrations applied.");

const port = process.env.PORT ?? "3000";
const web = spawn(process.execPath, ["--max-old-space-size=320", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", port], {
  stdio: "inherit", env: { ...rest, DATABASE_URL: app.href, APP_URL: process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}` } as NodeJS.ProcessEnv,
});
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => web.kill(s));
web.on("exit", (code) => process.exit(code ?? 0));

// Removes expired demo workspaces and old sessions: a minute after starting, then daily.
if (process.env.CRON_SECRET) {
  const tidy = () => fetch(`http://127.0.0.1:${port}/api/cron`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
    .then((r) => console.log(`Clean-up: ${r.status}`)).catch(() => console.log("Clean-up couldn't run. It will try again tomorrow."));
  setTimeout(tidy, 60_000); setInterval(tidy, 86_400_000);
}
