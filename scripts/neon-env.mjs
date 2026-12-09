/**
 * Writes the team's Neon connection string into .env.local as DATABASE_URL,
 * without ever printing it. Requires a one-time `npx neonctl auth` login.
 *
 *   npm run db:neon-env
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PROJECT_ID = process.env.NEON_PROJECT_ID ?? "bold-leaf-57253096";
const ENV_FILE = ".env.local";

let url;
try {
  url = execSync(
    `npx --yes neonctl@latest connection-string --project-id ${PROJECT_ID} --pooled`,
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], shell: true },
  ).trim();
} catch {
  console.error("Could not get the connection string. Log in first with: npx neonctl@latest auth");
  process.exit(1);
}

if (!/^postgres(ql)?:\/\//.test(url)) {
  console.error("neonctl did not return a postgres connection string.");
  process.exit(1);
}

// pg treats sslmode=require as verify-full today; say so explicitly to keep that
// strict behaviour after pg v9 changes the meaning of "require".
url = url.replace("sslmode=require", "sslmode=verify-full");

const lines = existsSync(ENV_FILE)
  ? readFileSync(ENV_FILE, "utf8").split(/\r?\n/).filter((l) => !l.startsWith("DATABASE_URL="))
  : [];
while (lines.length && lines[lines.length - 1] === "") lines.pop();
lines.push(`DATABASE_URL=${url}`, "");
writeFileSync(ENV_FILE, lines.join("\n"));

console.log(`DATABASE_URL for Neon project ${PROJECT_ID} written to ${ENV_FILE} (value not shown).`);
