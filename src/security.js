import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
export const token = () => randomBytes(32).toString("base64url");
export const hash = value => createHash("sha256").update(value).digest("hex");

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 1024) throw new Error("Passwort muss mindestens 12 Zeichen lang sein.");
  const salt = randomBytes(16);
  const result = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64url")}$${result.toString("base64url")}`;
}

export async function verifyPassword(password, stored) {
  if (typeof password !== "string" || Buffer.byteLength(password) > 1024 || typeof stored !== "string") return false;
  const [algorithm, n, r, p, salt, expected] = stored.split("$");
  if (algorithm !== "scrypt" || n !== "16384" || r !== "8" || p !== "1" || !salt || !expected) return false;
  const expectedBuffer = Buffer.from(expected, "base64url");
  if (expectedBuffer.length !== 64) return false;
  const actual = await scrypt(password, Buffer.from(salt, "base64url"), 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(actual, expectedBuffer);
}

export function cookies(header = "") {
  return Object.fromEntries(header.split(";").map(part => part.trim().split(/=(.*)/s).slice(0, 2)).filter(([key, value]) => key && value));
}
