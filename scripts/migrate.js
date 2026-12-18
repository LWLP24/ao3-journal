import { readdir, readFile } from "node:fs/promises";
import { pool, transaction } from "../src/db.js";

try {
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  for (const name of (await readdir(new URL("../migrations/", import.meta.url))).filter(n => n.endsWith(".sql")).sort()) {
    await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(7359142)");
      if ((await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name])).rowCount) return;
      await client.query(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
      await client.query("INSERT INTO schema_migrations(name) VALUES($1)", [name]);
      console.log(`Applied ${name}`);
    });
  }
} finally {
  await pool.end();
}
