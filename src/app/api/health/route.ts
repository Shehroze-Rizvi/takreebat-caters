import { connection } from "next/server";
import { query } from "@/lib/db";

// GET /api/health — confirms the app can reach PostgreSQL.
export async function GET() {
  // Run on every request, never prerendered at build time (no database then).
  await connection();
  try {
    const [row] = await query<{ now: string; version: string }>(
      "SELECT now() AS now, version() AS version",
    );
    return Response.json({ ok: true, db: row });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
