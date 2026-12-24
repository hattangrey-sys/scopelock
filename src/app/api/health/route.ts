import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { authDb } from "@/db";

export const dynamic = "force-dynamic";
export async function GET() {
  try { await authDb().execute(sql`select 1`); return NextResponse.json({ ok: true }); } catch { return NextResponse.json({ ok: false }, { status: 503 }); }
}
