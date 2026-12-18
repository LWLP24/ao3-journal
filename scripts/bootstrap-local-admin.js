import { randomUUID } from "node:crypto";
import { pool, transaction } from "../src/db.js";
import { hashPassword } from "../src/security.js";
import { isAdmin, normalizeEmail } from "../src/policy.js";

try {
  const username = process.env.LOCAL_ADMIN_USERNAME?.trim().toLowerCase();
  const email = normalizeEmail(process.env.LOCAL_ADMIN_EMAIL);
  const password = process.env.LOCAL_ADMIN_PASSWORD;
  if (!username && !email && !password) process.exitCode = 0;
  else {
    const url = new URL(process.env.PUBLIC_URL || "");
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Lokales Bootstrap-Admin-Konto ist nur für localhost zulässig.");
    if (!username || !/^[a-z0-9._@+-]{3,254}$/.test(username) || !email || !password) throw new Error("Lokale Admin-Konfiguration unvollständig.");
    if (!isAdmin({ email, email_verified: true, active: true })) throw new Error("Lokale Admin-E-Mail fehlt in ADMIN_EMAILS.");
    const passwordHash = await hashPassword(password);
    await transaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(7359143)");
      const existing = await client.query("SELECT username,email,email_verified,active FROM users WHERE username=$1 OR email=$2", [username, email]);
      if (existing.rowCount) {
        const account = existing.rows[0];
        if (existing.rowCount !== 1 || account.username !== username || account.email !== email || !account.email_verified || !account.active) {
          throw new Error("Lokales Admin-Konto kollidiert mit einem bestehenden Konto; vorhandene Konten werden nicht verändert.");
        }
        console.log("Lokales Admin-Konto existiert bereits; Passwort bleibt unverändert.");
      } else {
        await client.query("INSERT INTO users(id,username,password_hash,email,email_verified) VALUES($1,$2,$3,$4,true)", [randomUUID(), username, passwordHash, email]);
        console.log("Lokales Admin-Konto wurde angelegt.");
      }
    });
  }
} finally {
  await pool.end();
}
