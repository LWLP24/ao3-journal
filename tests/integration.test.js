import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import pg from "pg";
import { hashPassword } from "../src/security.js";

const database = process.env.TEST_DATABASE_URL;
test("PostgreSQL: authentication, isolation, import and conflict detection", { skip: !database }, async () => {
  const pool = new pg.Pool({ connectionString: database });
  const ids = [randomUUID(), randomUUID()];
  const suffix = randomUUID();
  const users = [`a-${suffix}`, `b-${suffix}`];
  const password = "test password twelve characters";
  const passwordHash = await hashPassword(password);
  const base = "http://localhost:18347";
  const server = spawn(process.execPath, ["src/server.js"], {
    env: { ...process.env, DATABASE_URL: database, PUBLIC_URL: base, PORT: "18347", LOG_LEVEL: "silent", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret" },
    stdio: "inherit"
  });
  try {
    for (let i = 0; i < ids.length; i++) await pool.query("INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)", [ids[i], users[i], passwordHash]);
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(base + "/health")).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, "server did not start");
    const request = (path, options = {}) => fetch(base + path, { redirect: "manual", ...options, headers: { origin: base, ...options.headers } });
    const login = async username => {
      const response = await request("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
      assert.equal(response.status, 200);
      return response.headers.get("set-cookie").split(";")[0];
    };
    const a = await login(users[0]);
    const b = await login(users[1]);
    assert.equal((await request("/api/journal")).status, 401);
    assert.equal((await request("/api/logout", { method: "POST", headers: { cookie: a, origin: "https://evil.example" } })).status, 403);
    const start = await request("/auth/google");
    assert.equal(start.status, 302);
    assert.equal(new URL(start.headers.get("location")).searchParams.get("client_id"), "test-client");
    const oauthCookie = start.headers.get("set-cookie").split(";")[0];
    const badCallback = await request("/auth/google/callback?state=incorrect&code=invalid", { headers: { cookie: oauthCookie } });
    assert.equal(badCallback.status, 302);
    assert.equal(badCallback.headers.get("location"), "/login.html?error=oauth");
    const link = await request("/auth/google/link", { method: "POST", headers: { cookie: a } });
    assert.equal(new URL((await link.json()).url).hostname, "accounts.google.com");
    const journal = await (await request("/api/journal", { headers: { cookie: a } })).json();
    const record = { id: "shared-id", date: "2026-03-20", words: 100, status: "finished", title: "Test", fandom: "", ship: "", author: "", url: "", rating: null, notes: "" };
    const state = { ...journal.reading, entries: [record] };
    const update = () => request("/api/journal/reading", { method: "PUT", headers: { cookie: a, "content-type": "application/json" }, body: JSON.stringify(state) });
    assert.equal((await update()).status, 200);
    assert.equal((await update()).status, 409);
    assert.deepEqual((await (await request("/api/journal", { headers: { cookie: b } })).json()).reading.entries, []);
    const oldBackup = { version: 1, entries: [record], goals: { 2026: 999 } };
    const imported = await request("/api/backup/import", { method: "POST", headers: { cookie: b, "content-type": "application/json" }, body: JSON.stringify(oldBackup) });
    assert.deepEqual(await imported.json(), { reading: 1, writing: 0 });
    const duplicate = await request("/api/backup/import", { method: "POST", headers: { cookie: b, "content-type": "application/json" }, body: JSON.stringify(oldBackup) });
    assert.equal((await duplicate.json()).reading, 0);
    const backup = await (await request("/api/backup", { headers: { cookie: b } })).json();
    assert.deepEqual(backup.entries, [record]);
    assert.deepEqual(backup.goals, { 2026: 999 });
    assert.deepEqual(backup.writing, { entries: [], goals: {} });
  } finally {
    server.kill();
    await pool.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [ids]);
    await pool.end();
  }
});
