import { pool } from "../src/db.js";
import { normalizeEmail } from "../src/policy.js";

try {
  const username = process.argv[2]?.trim().toLowerCase();
  const email = normalizeEmail(process.argv[3]);
  if (!username || !email) throw new Error("Benutzername und gültige E-Mail-Adresse angeben.");
  // This command is reserved for a trusted server administrator.
  const result = await pool.query("UPDATE users SET email=$2,email_verified=true WHERE username=$1 RETURNING id", [username, email]);
  if (!result.rowCount) throw new Error("Benutzer nicht gefunden.");
  console.log("E-Mail administrativ bestätigt:", email);
} finally {
  await pool.end();
}
