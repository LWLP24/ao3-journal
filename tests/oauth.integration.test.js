import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const database = process.env.TEST_DATABASE_URL;
test("Google registration trusts only authoritative verified emails without linking existing users", { skip: !database }, async () => {
  process.env.DATABASE_URL = database;
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  process.env.FACEBOOK_APP_ID = "test-client";
  process.env.FACEBOOK_APP_SECRET = "test-secret";
  process.env.ALLOW_REGISTRATION = "false";
  const suffix = randomUUID();
  const gmail = `reader-${suffix}@gmail.com`;
  const workspace = `reader-${suffix}@workspace.example`;
  const other = `reader-${suffix}@external.example`;
  const existing = `existing-${suffix}@gmail.com`;
  const denied = `denied-${suffix}@gmail.com`;
  process.env.ALLOWED_EMAILS = [gmail, workspace, other, existing].join(",");
  const { pool } = await import("../src/db.js");
  const { beginOAuth, finishOAuth } = await import("../src/oauth.js");
  const originalFetch = globalThis.fetch;
  const subjects = [];
  const auth = async (provider, claims, subject = randomUUID()) => {
    subjects.push(subject);
    const attempt = await beginOAuth(provider, "http://localhost:3000");
    globalThis.fetch = async url => new Response(JSON.stringify(
      String(url).includes("token") ? { access_token: "mock-token" } :
        { ...(provider === "facebook" ? { id: subject } : { sub: subject }), ...claims }
    ), { status: 200, headers: { "content-type": "application/json" } });
    return finishOAuth(provider, "http://localhost:3000", attempt.state, "mock-code", attempt.state, null);
  };
  try {
    const stableSubject = randomUUID();
    const first = await auth("google", { email: gmail, email_verified: true }, stableSubject);
    assert.ok(first.userId);
    const saved = await pool.query("SELECT email,email_verified FROM users WHERE id=$1", [first.userId]);
    assert.deepEqual(saved.rows[0], { email: gmail, email_verified: true });
    const allowed = process.env.ALLOWED_EMAILS;
    process.env.ALLOWED_EMAILS = "";
    assert.equal((await auth("google", { email: gmail, email_verified: true }, stableSubject)).userId, first.userId);
    process.env.ALLOWED_EMAILS = allowed;
    assert.ok((await auth("google", { email: workspace, email_verified: true, hd: "workspace.example" })).userId);
    assert.ok((await auth("google", { email: other, email_verified: true })).pending);
    assert.ok((await auth("google", { email: gmail, email_verified: false })).pending);
    assert.ok((await auth("facebook", { email: gmail, email_verified: true })).pending);
    await assert.rejects(() => auth("google", { email: denied, email_verified: true }));
    const existingId = randomUUID();
    await pool.query("INSERT INTO users(id,email,email_verified) VALUES($1,$2,true)", [existingId, existing]);
    await assert.rejects(() => auth("google", { email: existing, email_verified: true }));
    assert.equal((await pool.query("SELECT 1 FROM identities WHERE user_id=$1", [existingId])).rowCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await pool.query("DELETE FROM registration_requests WHERE subject=ANY($1::text[])", [subjects]);
    await pool.query("DELETE FROM users WHERE email=ANY($1::text[])", [[gmail, workspace, other, existing, denied]]);
    await pool.end();
  }
});
