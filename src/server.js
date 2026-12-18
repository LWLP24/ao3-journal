import Fastify from "fastify";
import { readFile } from "node:fs/promises";
import { pool } from "./db.js";
import { cookies, hash, token, verifyPassword, hashPassword } from "./security.js";
import { availableProviders, beginOAuth, finishOAuth } from "./oauth.js";
import { getBackup, getJournal, importBackup, replaceKind } from "./journal.js";

const baseUrl = (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/$/, "");
const publicUrl = new URL(baseUrl);
if (publicUrl.origin !== baseUrl || !["http:", "https:"].includes(publicUrl.protocol)) throw new Error("PUBLIC_URL must be an origin without path");
if (publicUrl.protocol !== "https:" && !["localhost", "127.0.0.1", "::1", "[::1]"].includes(publicUrl.hostname)) throw new Error("PUBLIC_URL requires HTTPS outside localhost");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL fehlt");
const secure = publicUrl.protocol === "https:";
const app = Fastify({ logger: { level: process.env.LOG_LEVEL || "info", redact: ["req.headers.cookie", "req.headers.authorization"] }, bodyLimit: 30000000, trustProxy: process.env.TRUSTED_PROXY || false });
// Account-link forms carry no fields. Parse their normal browser form content type.
app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_request, body, done) => done(null, body));
const sessionCookie = (value, maxAge) => `journal_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
const oauthCookie = (value, maxAge) => `journal_oauth=${value}; Path=/auth/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

app.addHook("onRequest", async (req, reply) => {
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Referrer-Policy", "no-referrer");
  reply.header("X-Frame-Options", "DENY");
  reply.header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (req.url.startsWith("/api/") || req.url.startsWith("/auth/")) reply.header("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin !== baseUrl) return reply.code(403).send({ error: "Ungültige Herkunft" });
});

async function currentUser(req) {
  const session = cookies(req.headers.cookie).journal_session;
  if (!session || session.length > 200) return null;
  const result = await pool.query("SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()", [hash(session)]);
  return result.rows[0]?.user_id || null;
}

async function requireUser(req, reply) {
  const user = await currentUser(req);
  if (!user) reply.code(401).send({ error: "Bitte anmelden" });
  return user;
}

async function setSession(reply, userId) {
  const value = token();
  await pool.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')", [hash(value), userId]);
  reply.header("Set-Cookie", sessionCookie(value, 30 * 24 * 60 * 60));
}

const loginAttempts = new Map();
const dummyPasswordHash = await hashPassword(token());
function limited(ip) {
  const now = Date.now();
  for (const [key, value] of loginAttempts) if (value.reset < now) loginAttempts.delete(key);
  const item = loginAttempts.get(ip) || { count: 0, reset: now + 15 * 60 * 1000 };
  item.count++;
  loginAttempts.set(ip, item);
  return item.count > 20;
}

app.get("/health", async (_, reply) => {
  try { await pool.query("SELECT 1"); return { status: "ok" }; }
  catch { return reply.code(503).send({ status: "unavailable" }); }
});
app.get("/api/auth/providers", async () => ({ providers: availableProviders() }));
app.get("/api/me", async (req, reply) => {
  const user = await requireUser(req, reply);
  if (!user) return;
  const identities = await pool.query("SELECT provider FROM identities WHERE user_id=$1 ORDER BY provider", [user]);
  const account = await pool.query("SELECT username, password_hash IS NOT NULL AS local FROM users WHERE id=$1", [user]);
  return { username: account.rows[0].username, local: account.rows[0].local, providers: identities.rows.map(r => r.provider) };
});
app.post("/api/login", async (req, reply) => {
  if (limited(req.ip)) return reply.code(429).send({ error: "Zu viele Versuche. Bitte später erneut versuchen." });
  const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase().slice(0, 254) : "";
  const password = req.body?.password;
  const result = await pool.query("SELECT id,password_hash FROM users WHERE username=$1", [username]);
  const valid = await verifyPassword(password, result.rows[0]?.password_hash || dummyPasswordHash);
  if (!result.rows[0] || !valid) return reply.code(401).send({ error: "Anmeldung fehlgeschlagen" });
  await setSession(reply, result.rows[0].id);
  return { ok: true };
});
app.post("/api/logout", async (req, reply) => {
  const value = cookies(req.headers.cookie).journal_session;
  if (value) await pool.query("DELETE FROM sessions WHERE token_hash=$1", [hash(value)]);
  reply.header("Set-Cookie", sessionCookie("", 0));
  return { ok: true };
});
app.get("/auth/:provider", async (req, reply) => {
  try {
    const result = await beginOAuth(req.params.provider, baseUrl);
    reply.header("Set-Cookie", oauthCookie(result.state, 600));
    return reply.redirect(result.url);
  } catch { return reply.code(404).send("Anbieter nicht verfügbar"); }
});
app.post("/auth/:provider/link", async (req, reply) => {
  const user = await requireUser(req, reply);
  if (!user) return;
  try {
    const result = await beginOAuth(req.params.provider, baseUrl, user);
    reply.header("Set-Cookie", oauthCookie(result.state, 600));
    return reply.redirect(result.url);
  } catch { return reply.code(404).send("Anbieter nicht verfügbar"); }
});
app.get("/auth/:provider/callback", async (req, reply) => {
  try {
    const user = await finishOAuth(req.params.provider, baseUrl, req.query.state, req.query.code, cookies(req.headers.cookie).journal_oauth, await currentUser(req));
    await setSession(reply, user);
    const session = reply.getHeader("Set-Cookie");
    reply.header("Set-Cookie", [session, oauthCookie("", 0)]);
    return reply.redirect("/");
  } catch (error) {
    req.log.warn({ reason: error.message }, "Login failed");
    reply.header("Set-Cookie", oauthCookie("", 0));
    return reply.redirect("/login.html?error=oauth");
  }
});
app.get("/api/journal", async (req, reply) => {
  const user = await requireUser(req, reply);
  if (user) return getJournal(user);
});
app.put("/api/journal/:kind", async (req, reply) => {
  const user = await requireUser(req, reply);
  if (!user) return;
  try {
    const revision = await replaceKind(user, req.params.kind, req.body);
    if (revision === null) return reply.code(409).send({ error: "Daten wurden auf einem anderen Gerät geändert. Bitte neu laden." });
    return { revision };
  } catch (error) {
    if (error.message.startsWith("Ungültig")) return reply.code(400).send({ error: error.message });
    throw error;
  }
});
app.get("/api/backup", async (req, reply) => {
  const user = await requireUser(req, reply);
  if (user) return getBackup(user);
});
app.post("/api/backup/import", async (req, reply) => {
  const user = await requireUser(req, reply);
  if (!user) return;
  try { return await importBackup(user, req.body); }
  catch (error) {
    if (error.message.startsWith("Ungültig")) return reply.code(400).send({ error: error.message });
    throw error;
  }
});

const staticFiles = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/login.html": ["login.html", "text/html; charset=utf-8"],
  "/login.js": ["login.js", "text/javascript; charset=utf-8"],
  "/bootstrap.js": ["bootstrap.js", "text/javascript; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/writing.js": ["writing.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"]
};
for (const [route, [file, type]] of Object.entries(staticFiles)) {
  app.get(route, async (_, reply) => reply.type(type).header("Cache-Control", "no-cache").send(await readFile(new URL(`../public/${file}`, import.meta.url))));
}

app.addHook("onClose", async () => pool.end());
await app.listen({ port: Number(process.env.PORT || 3000), host: "0.0.0.0" });
