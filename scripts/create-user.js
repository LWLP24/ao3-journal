import { randomUUID } from "node:crypto";
import { pool } from "../src/db.js";
import { hashPassword } from "../src/security.js";
import { normalizeEmail } from "../src/policy.js";

try {
  const username = process.argv[2]?.trim().toLowerCase();
  if (!username || !/^[a-z0-9._@+-]{3,254}$/.test(username)) throw new Error("Benutzername als Argument angeben (3–254 Zeichen).");
  const emailArgument = process.argv[3] || (username.includes("@") ? username : null);
  const email = emailArgument ? normalizeEmail(emailArgument) : null;
  if (emailArgument && !email) throw new Error("Ungültige E-Mail-Adresse");
  if (process.stdin.isTTY) throw new Error("Passwort sicher über stdin übergeben; siehe README.");
  let password = "";
  for await (const chunk of process.stdin) {
    password += chunk;
    if (password.length > 1026) throw new Error("Passwort zu lang");
  }
  password = password.replace(/\r?\n$/, "");
  const passwordHash = await hashPassword(password);
  // The trusted administrator running the CLI explicitly confirms the address.
  await pool.query("INSERT INTO users(id,username,password_hash,email,email_verified) VALUES($1,$2,$3,$4,$5)", [randomUUID(), username, passwordHash, email, !!email]);
  console.log("Benutzer angelegt:", username);
} finally {
  await pool.end();
}
