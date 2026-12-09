/**
 * Database CLI — runs the plain-SQL files in db/ against DATABASE_URL.
 *
 *   npm run db:migrate   apply new files in db/migrations (in filename order)
 *   npm run db:seed      run every file in db/seeds (in filename order)
 *   npm run db:reset     DROP the public schema, then migrate + seed (local dev only!)
 *
 * Each migration runs in its own transaction and is recorded in schema_migrations,
 * so it is applied exactly once. Name files 001_xxx.sql, 002_xxx.sql, ...
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local — rely on the real environment
}

const ROOT = path.resolve(__dirname, "..");
const MIGRATIONS = path.join(ROOT, "db", "migrations");
const SEEDS = path.join(ROOT, "db", "seeds");

const sqlFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

async function migrate(client: Client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT now()
    )`);
  const done = new Set(
    (await client.query<{ filename: string }>("SELECT filename FROM schema_migrations")).rows.map(
      (r) => r.filename,
    ),
  );
  const pending = sqlFiles(MIGRATIONS).filter((f) => !done.has(f));
  if (pending.length === 0) console.log("Migrations: up to date.");
  for (const file of pending) {
    const sql = readFileSync(path.join(MIGRATIONS, file), "utf8");
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`  applied ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    }
  }
}

async function seed(client: Client) {
  const files = sqlFiles(SEEDS);
  if (files.length === 0) console.log("Seeds: none found.");
  for (const file of files) {
    const sql = readFileSync(path.join(SEEDS, file), "utf8");
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("COMMIT");
      console.log(`  seeded ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw new Error(`Seed ${file} failed: ${(err as Error).message}`);
    }
  }
}

async function reset(client: Client) {
  console.log("Dropping and recreating schema public...");
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate(client);
  await seed(client);
}

async function main() {
  const command = process.argv[2];
  const actions: Record<string, (c: Client) => Promise<void>> = { migrate, seed, reset };
  const action = actions[command];
  if (!action) {
    console.error("Usage: tsx scripts/db.ts <migrate|seed|reset>");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
    process.exit(1);
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL, options: "-c timezone=Asia/Karachi" });
  await client.connect();
  try {
    await action(client);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
