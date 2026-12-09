// Runs every db/tests/*.test.mjs suite against DATABASE_URL (npm run db:test).
// Each suite exports { name, default: async (t) => {...} }.
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runSuite } from "./harness.mjs";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local — rely on the real environment
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Run npm run db:neon-env or fill in .env.local.");
  process.exit(1);
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith(".test.mjs")).sort();

let pass = 0;
let fail = 0;
for (const file of files) {
  const suite = await import(pathToFileURL(path.join(dir, file)).href);
  const result = await runSuite(suite.name ?? file, suite.default);
  pass += result.pass;
  fail += result.fail;
}
console.log(`\n${pass} passed, ${fail} failed (every suite rolled back; no data left behind)`);
process.exit(fail ? 1 : 0);
