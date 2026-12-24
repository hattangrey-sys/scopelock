import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { authDb } from "@/db";
import { sha256 } from "@/lib/crypto";

/** Housekeeping, for any scheduler: removes expired demo workspaces, sessions and counters. It never messages anyone. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET, given = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(Buffer.from(sha256(given)), Buffer.from(sha256(`Bearer ${secret}`)))) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const { rows } = await authDb().execute<{ n: number }>(sql`select purge_expired() n`);
  return NextResponse.json({ demosRemoved: rows[0].n });
}
