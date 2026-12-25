import Fastify, { LogController } from "fastify";
import { readFile } from "node:fs/promises";
import { pool, transaction } from "./db.js";
import { cookies, hash, token, verifyPassword, hashPassword } from "./security.js";
import { availableProviders, beginOAuth, finishOAuth } from "./oauth.js";
import { getBackup, getJournal, importBackup, replaceKind } from "./journal.js";
import { isAdmin, normalizeEmail } from "./policy.js";
import { beginLocal, completeRegistration, sendSocialConfirmation } from "./registration.js";
import { randomUUID } from "node:crypto";

const baseUrl = (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/$/, "");
const publicUrl = new URL(baseUrl);
const appVersion = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version;
if (publicUrl.origin !== baseUrl || !["http:", "https:"].includes(publicUrl.protocol)) throw new Error("PUBLIC_URL must be an origin without path");
if (publicUrl.protocol !== "https:" && !["localhost", "127.0.0.1", "::1", "[::1]"].includes(publicUrl.hostname)) throw new Error("PUBLIC_URL requires HTTPS outside localhost");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL fehlt");
const secure = publicUrl.protocol === "https:";
// Callback URLs contain authorization codes and must never be logged.
const app = Fastify({ logger: { level: process.env.LOG_LEVEL || "info", redact: ["req.headers.cookie", "req.headers.authorization"] }, logController: new LogController({ disableRequestLogging: true }), bodyLimit: 30000000, trustProxy: process.env.TRUSTED_PROXY || false });
const sessionCookie = (value, maxAge) => `journal_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
const oauthCookie = (value, maxAge) => `journal_oauth=${value}; Path=/auth/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
const pendingCookie = (value, maxAge) => `journal_pending=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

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
  const result = await pool.query("SELECT sessions.user_id FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=$1 AND sessions.expires_at>now() AND users.active", [hash(session)]);
  return result.rows[0]?.user_id || null;
}

async function requireUser(req, reply) {
  const user = await currentUser(req);
  if (!user) reply.code(401).send({ error: "Bitte anmelden" });
  return user;
}

async function setSession(reply, userId) {
  const value = token();
  await transaction(async client => {
    const account = await client.query("SELECT active FROM users WHERE id=$1 FOR UPDATE", [userId]);
    if (!account.rows[0]?.active) throw new Error("Konto nicht verfügbar");
    await client.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')", [hash(value), userId]);
  });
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
  const { rows: [account] } = await pool.query(`
    SELECT username, email, email_verified, active, password_hash IS NOT NULL AS local,
           (SELECT season_mode FROM site_settings) AS season_mode
    FROM users WHERE id=$1`, [user]);
  return {
    username: account.username, email: account.email, local: account.local,
    admin: isAdmin(account), providers: identities.rows.map(r => r.provider),
    seasonMode: account.season_mode
  };
});
app.post("/api/login", async (req, reply) => {
  if (limited(req.ip)) return reply.code(429).send({ error: "Zu viele Versuche. Bitte später erneut versuchen." });
  const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase().slice(0, 254) : "";
  const password = req.body?.password;
  const result = await pool.query("SELECT id,password_hash,active FROM users WHERE username=$1", [username]);
  const valid = await verifyPassword(password, result.rows[0]?.password_hash || dummyPasswordHash);
  if (!result.rows[0]?.active || !valid) return reply.code(401).send({ error: "Anmeldung fehlgeschlagen" });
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
    return { url: result.url };
  } catch { return reply.code(404).send("Anbieter nicht verfügbar"); }
});
app.get("/auth/:provider/callback", async (req, reply) => {
  try {
    const result = await finishOAuth(req.params.provider, baseUrl, req.query.state, req.query.code, cookies(req.headers.cookie).journal_oauth, await currentUser(req));
    if (result.pending) {
      reply.header("Set-Cookie", [pendingCookie(result.pending, 1800), oauthCookie("", 0)]);
      return reply.redirect("/social-register.html");
    }
    await setSession(reply, result.userId);
    const session = reply.getHeader("Set-Cookie");
    reply.header("Set-Cookie", [session, oauthCookie("", 0)]);
    return reply.redirect("/");
  } catch (error) {
    req.log.warn({ reason: error.message }, "Login failed");
    reply.header("Set-Cookie", oauthCookie("", 0));
    return reply.redirect("/login.html?error=oauth");
  }
});
app.post("/api/register", async (req, reply) => {
  if (limited(req.ip)) return reply.code(429).send({ error: "Zu viele Versuche" });
  try { await beginLocal(req.body?.email, baseUrl); }
  catch { return reply.code(503).send({ error: "E-Mail-Versand nicht verfügbar" }); }
  return { ok: true };
});
app.post("/api/social/email", async (req, reply) => {
  if (limited(req.ip)) return reply.code(429).send({ error: "Zu viele Versuche" });
  try { await sendSocialConfirmation(cookies(req.headers.cookie).journal_pending, req.body?.email, baseUrl); }
  catch { return reply.code(503).send({ error: "E-Mail-Versand nicht verfügbar" }); }
  return { ok: true };
});
app.post("/api/register/complete", async (req, reply) => {
  if (limited(req.ip)) return reply.code(429).send({ error: "Zu viele Versuche" });
  try {
    const pending = req.body?.social === true ? cookies(req.headers.cookie).journal_pending : null;
    const user = await completeRegistration({ confirmation: req.body?.token, password: req.body?.password, pending });
    await setSession(reply, user);
    const session = reply.getHeader("Set-Cookie");
    reply.header("Set-Cookie", [session, pendingCookie("", 0)]);
    return { ok: true };
  } catch {
    return reply.code(400).send({ error: "Bestätigung fehlgeschlagen. Der Link ist ungültig, abgelaufen oder das Konto existiert bereits." });
  }
});

async function requireAdmin(req, reply) {
  const user = await requireUser(req, reply);
  if (!user) return null;
  const account = (await pool.query("SELECT email,email_verified,active FROM users WHERE id=$1", [user])).rows[0];
  if (!isAdmin(account)) { reply.code(403).send({ error: "Keine Berechtigung" }); return null; }
  return user;
}
app.put("/api/admin/season", async (req, reply) => {
  if (!await requireAdmin(req, reply)) return;
  const mode = req.body?.mode;
  if (!["off", "auto", "spring", "summer", "autumn", "winter"].includes(mode)) {
    return reply.code(400).send({ error: "Ungültige Jahreszeit" });
  }
  // Keep the switch usable if the previous image is started again.
  await pool.query("UPDATE site_settings SET season_mode=$1, christmas_enabled=($1='winter')", [mode]);
  return { seasonMode: mode };
});
app.get("/api/admin/users", async (req, reply) => {
  if (!await requireAdmin(req, reply)) return;
  const result = await pool.query("SELECT id,username,email,email_verified,active,created_at FROM users ORDER BY created_at");
  return { users: result.rows };
});
app.post("/api/admin/users", async (req, reply) => {
  if (!await requireAdmin(req, reply)) return;
  const email = normalizeEmail(req.body?.email);
  if (!email) return reply.code(400).send({ error: "Ungültige E-Mail-Adresse" });
  const username = req.body?.username === undefined ? email : typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
  if (!/^[a-z0-9._@+-]{3,254}$/.test(username)) return reply.code(400).send({ error: "Ungültiger Benutzername" });
  try {
    const password = await hashPassword(req.body?.password);
    // Administrator explicitly provisions this local account; no auto-linking.
    await pool.query("INSERT INTO users(id,username,password_hash,email,email_verified) VALUES($1,$2,$3,$4,true)", [randomUUID(), username, password, email]);
    return { ok: true };
  } catch {
    return reply.code(400).send({ error: "Konto konnte nicht angelegt werden; Benutzername, E-Mail und Passwort prüfen." });
  }
});
app.post("/api/admin/users/:id/active", async (req, reply) => {
  const admin = await requireAdmin(req, reply);
  if (!admin) return;
  if (req.params.id === admin || typeof req.body?.active !== "boolean") return reply.code(400).send({ error: "Ungültige Änderung" });
  try {
    const found = await transaction(async client => {
      const result = await client.query("UPDATE users SET active=$2 WHERE id=$1 RETURNING id", [req.params.id, req.body.active]);
      if (result.rowCount && !req.body.active) await client.query("DELETE FROM sessions WHERE user_id=$1", [req.params.id]);
      return result.rowCount;
    });
    if (!found) return reply.code(404).send({ error: "Konto nicht gefunden" });
    return { ok: true };
  } catch { return reply.code(400).send({ error: "Ungültige Änderung" }); }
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
  "/register.html": ["register.html", "text/html; charset=utf-8"],
  "/social-register.html": ["social-register.html", "text/html; charset=utf-8"],
  "/confirm.html": ["confirm.html", "text/html; charset=utf-8"],
  "/registration.js": ["registration.js", "text/javascript; charset=utf-8"],
  "/admin.html": ["admin.html", "text/html; charset=utf-8"],
  "/admin.js": ["admin.js", "text/javascript; charset=utf-8"],
  "/bootstrap.js": ["bootstrap.js", "text/javascript; charset=utf-8"],
  "/christmas.js": ["christmas.js", "text/javascript; charset=utf-8"],
  "/seasons.js": ["seasons.js", "text/javascript; charset=utf-8"],
  "/season-art.js": ["season-art.js", "text/javascript; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/writing-metrics.js": ["writing-metrics.js", "text/javascript; charset=utf-8"],
  "/writing.js": ["writing.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
  "/assets/google.svg": ["assets/google.svg", "image/svg+xml"],
  "/assets/facebook.svg": ["assets/facebook.svg", "image/svg+xml"],
  "/assets/microsoft.svg": ["assets/microsoft.svg", "image/svg+xml"]
};
for (const [route, [file, type]] of Object.entries(staticFiles)) {
  app.get(route, async (_, reply) => {
    let content = await readFile(new URL(`../public/${file}`, import.meta.url));
    if (type.startsWith("text/html")) content = content.toString().replaceAll("__APP_VERSION__", appVersion);
    return reply.type(type).header("Cache-Control", "no-cache, must-revalidate").send(content);
  });
}

app.addHook("onClose", async () => pool.end());
await app.listen({ port: Number(process.env.PORT || 3000), host: "0.0.0.0" });
