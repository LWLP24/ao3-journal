import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { verifyPassword } from "../src/security.js";

const database = process.env.TEST_DATABASE_URL;
test("local admin bootstrap is restricted and never overwrites an account", { skip: !database }, async () => {
  const suffix = randomUUID();
  const username = `admin-${suffix}`;
  const email = `admin-${suffix}@example.test`;
  const password = "temporary bootstrap password";
  const pool = new pg.Pool({ connectionString: database });
  const environment = {
    ...process.env, DATABASE_URL: database, PUBLIC_URL: "http://localhost:3000",
    LOCAL_ADMIN_USERNAME: username, LOCAL_ADMIN_EMAIL: email,
    LOCAL_ADMIN_PASSWORD: password, ADMIN_EMAILS: email
  };
  const run = env => spawnSync(process.execPath, ["scripts/bootstrap-local-admin.js"], { env, encoding: "utf8" });
  try {
    const first = run(environment);
    assert.equal(first.status, 0, first.stderr);
    const second = run({ ...environment, LOCAL_ADMIN_PASSWORD: "different bootstrap password" });
    assert.equal(second.status, 0, second.stderr);
    const user = (await pool.query("SELECT password_hash,email_verified FROM users WHERE username=$1", [username])).rows[0];
    assert.equal(user.email_verified, true);
    assert.equal(await verifyPassword(password, user.password_hash), true);
    assert.equal(await verifyPassword("different bootstrap password", user.password_hash), false);
    const remote = run({ ...environment, PUBLIC_URL: "https://example.test" });
    assert.notEqual(remote.status, 0);
    const missingAdminEmail = run({ ...environment, ADMIN_EMAILS: "" });
    assert.notEqual(missingAdminEmail.status, 0);
  } finally {
    await pool.query("DELETE FROM users WHERE username=$1", [username]);
    await pool.end();
  }
});
