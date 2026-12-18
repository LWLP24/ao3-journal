import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, cookies } from "../src/security.js";

test("password hashing and verification", async () => {
  const password = "ein sicheres testpasswort";
  const hashed = await hashPassword(password);
  assert.notEqual(hashed, await hashPassword(password));
  assert.equal(await verifyPassword(password, hashed), true);
  assert.equal(await verifyPassword("anderes Passwort", hashed), false);
  await assert.rejects(() => hashPassword("kurz"));
});

test("cookie parser", () => assert.equal(cookies("test=x; session=abc").session, "abc"));
