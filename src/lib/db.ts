import "server-only";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Timestamps are stored without a time zone in Pakistan time. Keep them as the
// plain strings PostgreSQL sends ("2026-12-19 19:00:00") instead of letting the
// driver shift them into the server's own time zone. NUMERIC already arrives
// as a string, so money is never rounded by JavaScript floats.
types.setTypeParser(1114, (v) => v); // timestamp
types.setTypeParser(1082, (v) => v); // date

// One pool per server process. In dev, Next.js hot-reloads modules, so the
// pool is cached on globalThis to avoid opening a new pool on every reload.
const globalForPg = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForPg.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    // Neon's pooler ignores the database's time-zone setting, so ask for it on
    // every connection: deadlines (72 h, 5 days) are compared with now().
    options: "-c timezone=Asia/Karachi",
    max: 10,
  });

if (process.env.NODE_ENV !== "production") globalForPg.pgPool = pool;

/** Run one parameterised SQL statement. Always pass values as params, never by string concatenation. */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await pool.query<T>(text, params);
  return result.rows;
}

/** First row or null. */
export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** Run several statements in one transaction; rolls back if fn throws. */
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
