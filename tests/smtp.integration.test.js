import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:tls";
import pg from "pg";
import { hash } from "../src/security.js";

const database = process.env.TEST_DATABASE_URL;
const certFile = process.env.TEST_SMTP_CERT;
const keyFile = process.env.TEST_SMTP_KEY;

test("SMTP confirmation for local and social registration", { skip: !database || !certFile || !keyFile }, async () => {
  const cert = await readFile(certFile);
  const key = await readFile(keyFile);
  const messages = [];
  const smtp = createServer({ cert, key }, socket => {
    let buffer = "", data = false, lines = [];
    socket.write("220 localhost ESMTP\r\n");
    socket.on("data", chunk => {
      buffer += chunk.toString();
      let end;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
        if (data) {
          if (line === ".") { messages.push(lines.join("\r\n")); lines = []; data = false; socket.write("250 OK\r\n"); }
          else lines.push(line);
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write("250-localhost\r\n250 SIZE 10000000\r\n");
        else if (/^DATA/i.test(line)) { data = true; socket.write("354 End with dot\r\n"); }
        else if (/^QUIT/i.test(line)) socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise(resolve => smtp.listen(0, "127.0.0.1", resolve));
  const smtpPort = smtp.address().port;
  const pool = new pg.Pool({ connectionString: database });
  const suffix = randomUUID();
  const localEmail = `smtp-local-${suffix}@example.test`;
  const socialEmails = ["google", "microsoft", "facebook"].map(name => `smtp-${name}-${suffix}@example.test`);
  const base = "http://localhost:18348";
  const server = spawn(process.execPath, ["src/server.js"], {
    env: { ...process.env, DATABASE_URL: database, PUBLIC_URL: base, PORT: "18348", LOG_LEVEL: "silent", ALLOW_REGISTRATION: "false",
      ALLOWED_EMAILS: [localEmail, ...socialEmails].join(","), SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtpPort), SMTP_SECURE: "true",
      SMTP_FROM: "journal@example.test", SMTP_USER: "", NODE_EXTRA_CA_CERTS: certFile },
    stdio: "inherit"
  });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(base + "/health")).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready);
    const post = (path, body, cookie) => fetch(base + path, { method: "POST", headers: { origin: base, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    const getToken = () => {
      const message = messages.at(-1).replace(/=\r?\n/g, "").replace(/=3D/gi, "=");
      return message.match(/#(?:social=1&)?token=([A-Za-z0-9_-]+)/)?.[1];
    };
    assert.equal((await post("/api/register", { email: localEmail })).status, 200);
    assert.equal(messages.length, 1);
    const localToken = getToken();
    assert.ok(localToken);
    assert.equal((await post("/api/register/complete", { token: localToken, password: "A-secure-local-password" })).status, 200);
    assert.equal((await post("/api/register", { email: `denied-${suffix}@example.test` })).status, 200);
    assert.equal(messages.length, 1);
    for (const [index, provider] of ["google", "microsoft", "facebook"].entries()) {
      const pending = randomUUID();
      await pool.query("INSERT INTO registration_requests(id_hash,kind,provider,subject,email,expires_at) VALUES($1,'social',$2,$3,$4,now()+interval '30 minutes')", [hash(pending), provider, suffix, socialEmails[index]]);
      assert.equal((await post("/api/social/email", { email: localEmail }, `journal_pending=${pending}`)).status, 200);
      assert.equal(messages.length, index + 1);
      assert.equal((await post("/api/social/email", { email: socialEmails[index] }, `journal_pending=${pending}`)).status, 200);
      assert.equal(messages.length, index + 2);
      const socialToken = getToken();
      assert.ok(socialToken);
      assert.equal((await post("/api/register/complete", { token: socialToken, social: true }, `journal_pending=${pending}`)).status, 200);
    }
  } finally {
    server.kill();
    await pool.query("DELETE FROM users WHERE email=ANY($1::text[])", [[localEmail, ...socialEmails]]);
    await pool.query("DELETE FROM registration_requests WHERE email=ANY($1::text[]) OR subject=$2", [[localEmail, ...socialEmails], suffix]);
    await pool.end();
    await new Promise(resolve => smtp.close(resolve));
  }
});
