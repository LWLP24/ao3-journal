import { randomUUID } from "node:crypto";
import { pool, transaction } from "./db.js";
import { hash, hashPassword, token } from "./security.js";
import { mayRegister, normalizeEmail } from "./policy.js";
import { sendConfirmation } from "./mail.js";

export async function beginLocal(email, baseUrl) {
  email = normalizeEmail(email);
  if (!email || !mayRegister(email)) return;
  const confirmation = token();
  await pool.query("DELETE FROM registration_requests WHERE expires_at < now()");
  await pool.query("INSERT INTO registration_requests(id_hash,kind,email,confirmation_hash,expires_at) VALUES($1,'local',$2,$3,now()+interval '30 minutes')", [hash(token()), email, hash(confirmation)]);
  await sendConfirmation(email, `${baseUrl}/confirm.html#token=${confirmation}`);
}

export async function beginSocial(provider, subject, providerEmail) {
  const pending = token();
  await pool.query("DELETE FROM registration_requests WHERE expires_at < now()");
  await pool.query("INSERT INTO registration_requests(id_hash,kind,provider,subject,email,expires_at) VALUES($1,'social',$2,$3,$4,now()+interval '30 minutes')", [hash(pending), provider, subject, providerEmail]);
  return pending;
}

export async function sendSocialConfirmation(pending, email, baseUrl) {
  email = normalizeEmail(email);
  if (!pending || !email || !mayRegister(email)) return;
  const confirmation = token();
  const result = await pool.query("UPDATE registration_requests SET confirmation_hash=$3 WHERE id_hash=$1 AND kind='social' AND email=$2 AND expires_at>now() RETURNING id_hash", [hash(pending), email, hash(confirmation)]);
  if (result.rowCount) await sendConfirmation(email, `${baseUrl}/confirm.html#social=1&token=${confirmation}`);
}

export async function completeRegistration({ confirmation, password, pending }) {
  if (typeof confirmation !== "string" || confirmation.length > 200) throw new Error("Ungültiger Bestätigungslink");
  const passwordHash = pending ? null : await hashPassword(password);
  return transaction(async client => {
    const result = await client.query("SELECT * FROM registration_requests WHERE confirmation_hash=$1 AND expires_at>now() FOR UPDATE", [hash(confirmation)]);
    const request = result.rows[0];
    if (!request || !mayRegister(request.email)) throw new Error("Ungültiger Bestätigungslink");
    if (request.kind === "social" && (!pending || hash(pending) !== request.id_hash)) throw new Error("Bitte den Link im Browser der Anmeldung öffnen");
    if (request.kind === "local" && pending) throw new Error("Ungültiger Bestätigungslink");
    const userId = randomUUID();
    // Same email never silently links or takes over an existing account.
    await client.query("INSERT INTO users(id,username,password_hash,email,email_verified) VALUES($1,$2,$3,$4,true)", [userId, request.kind === "local" ? request.email : null, passwordHash, request.email]);
    if (request.kind === "social") {
      await client.query("INSERT INTO identities(provider,issuer,subject,user_id) VALUES($1,$1,$2,$3)", [request.provider, request.subject, userId]);
    }
    await client.query("DELETE FROM registration_requests WHERE id_hash=$1", [request.id_hash]);
    return userId;
  });
}
