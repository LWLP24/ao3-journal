import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import pg from "pg";
import pkg from "../package.json" with { type: "json" };
import { hashPassword } from "../src/security.js";
import { hash } from "../src/security.js";

const database = process.env.TEST_DATABASE_URL;
test("PostgreSQL: authentication, isolation, import and conflict detection", { skip: !database }, async () => {
  const pool = new pg.Pool({ connectionString: database });
  const ids = [randomUUID(), randomUUID()];
  const suffix = randomUUID();
  const users = [`a-${suffix}`, `b-${suffix}`];
  const adminEmail = `admin-${suffix}@example.test`;
  const localEmail = `local-${suffix}@example.test`;
  const socialEmail = `social-${suffix}@example.test`;
  const deniedEmail = `denied-${suffix}@example.test`;
  const createdEmail = `created-${suffix}@example.test`;
  const createdUsername = `created-${suffix}`;
  const legacyEmail = `legacy-${suffix}@example.test`;
  const password = "test password twelve characters";
  const passwordHash = await hashPassword(password);
  const base = "http://localhost:18347";
  const server = spawn(process.execPath, ["src/server.js"], {
    env: { ...process.env, DATABASE_URL: database, PUBLIC_URL: base, PORT: "18347", LOG_LEVEL: "silent", GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", MICROSOFT_CLIENT_ID: "", MICROSOFT_CLIENT_SECRET: "", FACEBOOK_APP_ID: "", FACEBOOK_APP_SECRET: "", ALLOW_REGISTRATION: "false", ADMIN_EMAILS: adminEmail, ALLOWED_EMAILS: `${localEmail},${socialEmail}` },
    stdio: "inherit"
  });
  try {
    for (let i = 0; i < ids.length; i++) await pool.query("INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)", [ids[i], users[i], passwordHash]);
    await pool.query("UPDATE users SET email=$2,email_verified=true WHERE id=$1", [ids[0], adminEmail]);
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(base + "/health")).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, "server did not start");
    const request = (path, options = {}) => fetch(base + path, { redirect: "manual", ...options, headers: { origin: base, ...options.headers } });
    const home = await request("/");
    const homeHtml = await home.text();
    assert.equal(home.status, 200);
    assert.match(home.headers.get("cache-control"), /no-cache, must-revalidate/);
    assert.ok(homeHtml.includes(`style.css?v=${pkg.version}`));
    assert.ok(homeHtml.includes(`bootstrap.js?v=${pkg.version}`));
    assert.ok(homeHtml.includes(`Version v${pkg.version}`));
    for (const id of ["fandoms", "ships"]) assert.ok(homeHtml.includes(`<details id="${id}-section" open>`));
    assert.ok(homeHtml.includes('<details id="tropes-section">'));
    for (const path of ["/login.html", "/register.html", "/social-register.html", "/confirm.html", "/admin.html"]) {
      const page = await request(path);
      const html = await page.text();
      assert.equal(page.status, 200);
      assert.ok(html.includes(`Version v${pkg.version}`));
      assert.doesNotMatch(html, /__APP_VERSION__/);
    }
    const loginHtml = await (await request("/login.html")).text();
    assert.ok(loginHtml.includes(`login.js?v=${pkg.version}`));
    const bootstrap = await (await request(`/bootstrap.js?v=${pkg.version}`)).text();
    assert.match(bootstrap, /script\.src = `\$\{source\}\?v=\$\{encodeURIComponent\(assetVersion\)\}`/);
    const writingMetrics = await request(`/writing-metrics.js?v=${pkg.version}`);
    for (const script of ["christmas", "seasons", "season-art"]) {
      assert.equal((await request(`/${script}.js?v=${pkg.version}`)).status, 200);
    }
    assert.equal(writingMetrics.status, 200);
    assert.match(await writingMetrics.text(), /calculateWritingMetrics/);
    assert.deepEqual((await (await request("/api/auth/providers")).json()).providers, ["google"]);
    for (const name of ["google", "facebook", "microsoft"]) {
      const icon = await request(`/assets/${name}.svg`);
      assert.equal(icon.status, 200);
      assert.match(icon.headers.get("content-type"), /^image\/svg\+xml/);
      assert.match(await icon.text(), /<svg/);
    }
    const login = async username => {
      const response = await request("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
      assert.equal(response.status, 200);
      return response.headers.get("set-cookie").split(";")[0];
    };
    const a = await login(users[0]);
    const b = await login(users[1]);
    assert.equal((await request("/api/ao3/metadata", { method: "POST" })).status, 404);
    assert.equal((await request("/api/admin/users", { headers: { cookie: a } })).status, 200);
    assert.equal((await request("/api/admin/users", { headers: { cookie: b } })).status, 403);
    const account = async cookie => (await request("/api/me", { headers: { cookie } })).json();
    const setSeason = (cookie, mode) => request("/api/admin/season", {
      method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ mode })
    });
    const previous = (await account(a)).seasonMode;
    const modes = ["spring", "summer", "autumn", "winter", "auto", "off"];
    assert.ok(modes.includes(previous));
    try {
      assert.equal((await setSeason("", "winter")).status, 401);
      assert.equal((await setSeason(b, "summer")).status, 403);
      for (const invalid of [true, "fall", "", null, ["spring"]]) {
        assert.equal((await setSeason(a, invalid)).status, 400);
      }
      assert.equal((await account(b)).seasonMode, previous);
      for (const mode of modes) {
        assert.equal((await setSeason(a, mode)).status, 200);
        assert.equal((await account(b)).seasonMode, mode);
      }
    } finally {
      await pool.query("UPDATE site_settings SET season_mode=$1, christmas_enabled=($1='winter')", [previous]);
    }
    const createUser = (body) => request("/api/admin/users", { method: "POST", headers: { cookie: a, "content-type": "application/json" }, body: JSON.stringify(body) });
    assert.equal((await createUser({ username: createdUsername, email: createdEmail, password })).status, 200);
    await login(createdUsername);
    assert.equal((await createUser({ email: legacyEmail, password })).status, 200);
    await login(legacyEmail);
    const listed = await (await request("/api/admin/users", { headers: { cookie: a } })).json();
    assert.ok(listed.users.some(user => user.username === createdUsername && user.email === createdEmail));
    assert.equal((await request(`/api/admin/users/${ids[0]}/active`, { method: "POST", headers: { cookie: a, "content-type": "application/json" }, body: JSON.stringify({ active: false }) })).status, 400);
    const localToken = randomUUID();
    await pool.query("INSERT INTO registration_requests(id_hash,kind,email,confirmation_hash,expires_at) VALUES($1,'local',$2,$3,now()+interval '30 minutes')", [hash(randomUUID()), localEmail, hash(localToken)]);
    const complete = async (token, extra = {}) => request("/api/register/complete", { method: "POST", headers: { "content-type": "application/json", ...extra.headers }, body: JSON.stringify({ token, password, ...extra.body }) });
    assert.equal((await complete(localToken)).status, 200);
    assert.equal((await complete(localToken)).status, 400);
    const deniedToken = randomUUID();
    await pool.query("INSERT INTO registration_requests(id_hash,kind,email,confirmation_hash,expires_at) VALUES($1,'local',$2,$3,now()+interval '30 minutes')", [hash(randomUUID()), deniedEmail, hash(deniedToken)]);
    assert.equal((await complete(deniedToken)).status, 400);
    const pending = randomUUID();
    const socialToken = randomUUID();
    await pool.query("INSERT INTO registration_requests(id_hash,kind,email,confirmation_hash,provider,subject,expires_at) VALUES($1,'social',$2,$3,'google',$4,now()+interval '30 minutes')", [hash(pending), socialEmail, hash(socialToken), suffix]);
    assert.equal((await complete(socialToken, { body: { social: true } })).status, 400);
    assert.equal((await complete(socialToken, { headers: { cookie: `journal_pending=${pending}` }, body: { social: true } })).status, 200);
    assert.equal((await complete(socialToken, { headers: { cookie: `journal_pending=${pending}` }, body: { social: true } })).status, 400);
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
    const record = { id: "shared-id", date: "2026-03-20", endDate: "2026-03-22", format: "podfic", words: 100, status: "paused", title: "Test", fandom: "Orbit", ship: "Moon/Sun", author: "", url: "", rating: null, notes: "", tropes: ["Slow Burn"] };
    const state = { ...journal.reading, entries: [record], customTropes: ["Time Loop"], customFandoms: ["Nebula"], customShips: ["April/May"] };
    const update = () => request("/api/journal/reading", { method: "PUT", headers: { cookie: a, "content-type": "application/json" }, body: JSON.stringify(state) });
    assert.equal((await update()).status, 200);
    assert.equal((await update()).status, 409);
    const savedReading = (await (await request("/api/journal", { headers: { cookie: a } })).json()).reading;
    assert.deepEqual(savedReading.entries, [record]);
    assert.deepEqual(savedReading.customTropes, ["Time Loop"]);
    assert.deepEqual(savedReading.customFandoms, ["Nebula", "Orbit"]);
    assert.deepEqual(savedReading.customShips, ["April/May", "Moon/Sun"]);
    const writingRecord = { id: "writing-range", date: "2026-03-21", endDate: "2026-03-23", status: "active", words: 150, project: "", fandom: "Space", chapter: "", notes: "" };
    const writingUpdate = await request("/api/journal/writing", { method: "PUT", headers: { cookie: a, "content-type": "application/json" }, body: JSON.stringify({ ...journal.writing, entries: [writingRecord] }) });
    assert.equal(writingUpdate.status, 200);
    const accountBackup = await (await request("/api/backup", { headers: { cookie: a } })).json();
    assert.deepEqual(accountBackup.entries, [record]);
    assert.deepEqual(accountBackup.customTropes, ["Time Loop"]);
    assert.deepEqual(accountBackup.customFandoms, ["Nebula", "Orbit", "Space"]);
    assert.deepEqual(accountBackup.customShips, ["April/May", "Moon/Sun"]);
    assert.ok(!Object.hasOwn(accountBackup, "seasonMode"));
    assert.deepEqual(accountBackup.writing.entries, [writingRecord]);
    state.revision = savedReading.revision;
    state.entries = [];
    state.customFandoms = [];
    state.customShips = [];
    assert.equal((await update()).status, 200);
    const afterDeletion = (await (await request("/api/journal", { headers: { cookie: a } })).json()).reading;
    assert.deepEqual(afterDeletion.customFandoms, ["Nebula", "Orbit", "Space"]);
    assert.deepEqual(afterDeletion.customShips, ["April/May", "Moon/Sun"]);
    const other = (await (await request("/api/journal", { headers: { cookie: b } })).json()).reading;
    assert.deepEqual(other.entries, []);
    assert.deepEqual(other.customFandoms, []);
    assert.deepEqual(other.customShips, []);
    const oldBackup = { version: 1, entries: [record], goals: { 2026: 999 }, customTropes: ["My trope"] };
    const imported = await request("/api/backup/import", { method: "POST", headers: { cookie: b, "content-type": "application/json" }, body: JSON.stringify(oldBackup) });
    assert.deepEqual(await imported.json(), { reading: 1, writing: 0 });
    const duplicate = await request("/api/backup/import", { method: "POST", headers: { cookie: b, "content-type": "application/json" }, body: JSON.stringify({ ...oldBackup, customFandoms: ["orbit", "Another"], customShips: ["A/B"] }) });
    assert.equal((await duplicate.json()).reading, 0);
    const backup = await (await request("/api/backup", { headers: { cookie: b } })).json();
    assert.deepEqual(backup.entries, [record]);
    assert.deepEqual(backup.customTropes, ["My trope"]);
    assert.deepEqual(backup.customFandoms, ["Another", "Orbit"]);
    assert.deepEqual(backup.customShips, ["A/B", "Moon/Sun"]);
    assert.deepEqual(backup.goals, { 2026: 999 });
    assert.deepEqual(backup.writing, { entries: [], goals: {} });
    const disable = await request(`/api/admin/users/${ids[1]}/active`, { method: "POST", headers: { cookie: a, "content-type": "application/json" }, body: JSON.stringify({ active: false }) });
    assert.equal(disable.status, 200);
    assert.equal((await request("/api/journal", { headers: { cookie: b } })).status, 401);
    assert.equal((await request("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: users[1], password }) })).status, 401);
  } finally {
    server.kill();
    await pool.query("DELETE FROM registration_requests WHERE email=ANY($1::text[])", [[localEmail, socialEmail, deniedEmail]]);
    await pool.query("DELETE FROM users WHERE email=ANY($1::text[])", [[localEmail, socialEmail, createdEmail, legacyEmail]]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [ids]);
    await pool.end();
  }
});
