import test from "node:test";
import assert from "node:assert/strict";
import { googleEmailIsAuthoritative, isAdmin, mayRegister, normalizeEmail } from "../src/policy.js";

test("allowlisted addresses bypass closed registration, but others do not", () => {
  process.env.ALLOW_REGISTRATION = "false";
  process.env.ALLOWED_EMAILS = "ONE@example.com, two@example.org";
  assert.equal(mayRegister(" one@EXAMPLE.com "), true);
  assert.equal(mayRegister("other@example.com"), false);
  process.env.ALLOW_REGISTRATION = "true";
  assert.equal(mayRegister("other@example.com"), true);
  assert.equal(normalizeEmail("not-an-email"), null);
});

test("admin access requires matching, verified, active email", () => {
  process.env.ADMIN_EMAILS = "admin@example.com";
  assert.equal(isAdmin({ email: "ADMIN@example.com", email_verified: true, active: true }), true);
  assert.equal(isAdmin({ email: "admin@example.com", email_verified: false, active: true }), false);
  assert.equal(isAdmin({ email: "admin@example.com", email_verified: true, active: false }), false);
});

test("Google authoritative email requires verification and a hosted domain", () => {
  assert.equal(googleEmailIsAuthoritative({ email: "reader@gmail.com", email_verified: true }), true);
  assert.equal(googleEmailIsAuthoritative({ email: "reader@workspace.example", email_verified: true, hd: "workspace.example" }), true);
  assert.equal(googleEmailIsAuthoritative({ email: "reader@gmail.com", email_verified: false }), false);
  assert.equal(googleEmailIsAuthoritative({ email: "reader@gmail.com", email_verified: "true" }), false);
  assert.equal(googleEmailIsAuthoritative({ email: "reader@example.com", email_verified: true }), false);
  assert.equal(googleEmailIsAuthoritative({ email: "reader@example.com", email_verified: true, hd: "other.example" }), false);
});
