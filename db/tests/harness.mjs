// Minimal SQL test harness. Each suite runs in one transaction that is always
// rolled back, so tests never change the database they run against. Every step runs in a
// savepoint, and deferred constraint triggers are forced to fire at the end of
// the step (SET CONSTRAINTS ALL IMMEDIATE), as they would at COMMIT.
import pg from "pg";

const TABLES = ["client", "staff", "venue", "vendor", "package", "menu_item", "event", "catering_order",
                "order_item", "order_change", "payment", "attendee", "event_staff", "expense"];

// Move every SERIAL counter past the highest id inserted explicitly.
const SYNC_SEQUENCES = `DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT table_name t, column_name k FROM information_schema.columns
           WHERE table_schema = 'public' AND column_default LIKE 'nextval%' LOOP
    EXECUTE format('SELECT setval(pg_get_serial_sequence(%L,%L), COALESCE((SELECT MAX(%I) FROM %I),0)+1, false)',
                   r.t, r.k, r.k, r.t);
  END LOOP; END $$`;

export async function runSuite(name, body) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, options: "-c timezone=Asia/Karachi" });
  await client.connect();
  await client.query("BEGIN");
  // Start each suite from empty tables. TRUNCATE ... RESTART IDENTITY is
  // transactional, so the final ROLLBACK restores the real data and the id
  // counters exactly as they were (the tests can run on the seeded database).
  await client.query(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);
  let pass = 0;
  let fail = 0;
  const log = (ok, label, detail = "") => {
    console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${detail ? ` -> ${detail}` : ""}`);
    if (ok) pass++;
    else fail++;
  };
  const step = async (sql) => {
    await client.query("SAVEPOINT step");
    try {
      await client.query(sql);
      await client.query("SET CONSTRAINTS ALL IMMEDIATE");
      await client.query("SET CONSTRAINTS ALL DEFERRED");
      await client.query("RELEASE SAVEPOINT step");
      return null;
    } catch (err) {
      await client.query("ROLLBACK TO SAVEPOINT step");
      return err;
    }
  };

  const t = {
    section: (title) => console.log(`${title}:`),
    /** Statement(s) that must succeed. */
    good: async (label, sql) => {
      const err = await step(sql);
      log(!err, label, err?.message);
    },
    /** Statement(s) that must be rejected by the named constraint or trigger. */
    reject: async (label, sql, expected) => {
      const err = await step(sql);
      if (!err) return log(false, label, "was accepted");
      log(err.constraint === expected, label, `rejected by ${err.constraint || err.message}`);
    },
    /** A boolean SQL expression that must be true. */
    check: async (label, expr) => {
      await client.query("SAVEPOINT chk");
      try {
        const { rows } = await client.query(`SELECT (${expr}) AS ok`);
        await client.query("RELEASE SAVEPOINT chk");
        log(rows[0].ok === true, label, rows[0].ok === true ? "" : "check was false");
      } catch (err) {
        await client.query("ROLLBACK TO SAVEPOINT chk");
        log(false, label, `check query failed: ${err.message}`);
      }
    },
    sql: (text) => client.query(text),
    syncSequences: () => client.query(SYNC_SEQUENCES),
  };

  console.log(`\n== ${name}`);
  try {
    await body(t);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
  return { pass, fail };
}
