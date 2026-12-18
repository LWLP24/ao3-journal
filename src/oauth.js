import { createHash, randomUUID } from "node:crypto";
import { pool, transaction } from "./db.js";
import { hash, token } from "./security.js";
import { beginSocial } from "./registration.js";
import { googleEmailIsAuthoritative, mayRegister, normalizeEmail } from "./policy.js";

const config = {
  google: {
    id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET,
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token", profile: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid email", pkce: true
  },
  microsoft: {
    id: process.env.MICROSOFT_CLIENT_ID, secret: process.env.MICROSOFT_CLIENT_SECRET,
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    profile: "https://graph.microsoft.com/oidc/userinfo", scope: "openid email", pkce: true
  },
  facebook: {
    id: process.env.FACEBOOK_APP_ID, secret: process.env.FACEBOOK_APP_SECRET,
    authorize: "https://www.facebook.com/v27.0/dialog/oauth",
    token: "https://graph.facebook.com/v27.0/oauth/access_token",
    profile: "https://graph.facebook.com/v27.0/me?fields=id,email", scope: "public_profile,email", pkce: false
  }
};

export const availableProviders = () => Object.keys(config).filter(name => config[name].id && config[name].secret);

function provider(name) {
  if (!availableProviders().includes(name)) throw new Error("Anbieter nicht konfiguriert");
  return config[name];
}

export async function beginOAuth(name, baseUrl, linkUserId = null) {
  const c = provider(name);
  const state = token();
  const verifier = c.pkce ? token() : null;
  await pool.query("DELETE FROM oauth_attempts WHERE expires_at < now()");
  await pool.query("INSERT INTO oauth_attempts(state_hash,provider,verifier,link_user_id,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')", [hash(state), name, verifier, linkUserId]);
  const url = new URL(c.authorize);
  const params = {
    response_type: "code", client_id: c.id, redirect_uri: `${baseUrl}/auth/${name}/callback`,
    scope: c.scope, state
  };
  if (verifier) {
    params.code_challenge = createHash("sha256").update(verifier).digest("base64url");
    params.code_challenge_method = "S256";
  }
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return { state, url: url.href };
}

async function responseJson(response) {
  if (!response.ok) throw new Error("Anbieteranfrage fehlgeschlagen");
  const data = await response.json();
  if (data.error) throw new Error("Anbieteranfrage fehlgeschlagen");
  return data;
}

export async function finishOAuth(name, baseUrl, state, code, cookieState, currentUserId) {
  const c = provider(name);
  if (!state || !code || !cookieState || state !== cookieState || state.length > 200 || code.length > 4096) throw new Error("Ungültiger Login-Vorgang");
  // Consume the attempt exactly once before contacting the provider.
  const result = await pool.query("DELETE FROM oauth_attempts WHERE state_hash=$1 AND provider=$2 AND expires_at>now() RETURNING *", [hash(state), name]);
  const attempt = result.rows[0];
  if (!attempt || (attempt.link_user_id && attempt.link_user_id !== currentUserId)) throw new Error("Login-Vorgang abgelaufen");
  const body = new URLSearchParams({
    client_id: c.id, client_secret: c.secret, code, grant_type: "authorization_code",
    redirect_uri: `${baseUrl}/auth/${name}/callback`
  });
  if (attempt.verifier) body.set("code_verifier", attempt.verifier);
  const tokens = await responseJson(await fetch(c.token, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body, signal: AbortSignal.timeout(10000), redirect: "error"
  }));
  if (typeof tokens.access_token !== "string") throw new Error("Kein Zugriffstoken");
  const profile = await responseJson(await fetch(c.profile, {
    headers: { authorization: `Bearer ${tokens.access_token}`, accept: "application/json" },
    signal: AbortSignal.timeout(10000), redirect: "error"
  }));
  const subject = name === "facebook" ? profile.id : profile.sub;
  if (typeof subject !== "string" || !subject || subject.length > 512) throw new Error("Keine Benutzerkennung");
  // The subject comes from the provider's authenticated userinfo endpoint, not browser input.
  const resolved = await transaction(async client => {
    const identity = await client.query("SELECT user_id FROM identities WHERE provider=$1 AND issuer=$2 AND subject=$3", [name, name, subject]);
    if (attempt.link_user_id) {
      if (identity.rowCount && identity.rows[0].user_id !== attempt.link_user_id) throw new Error("Dieser Login ist bereits verknüpft");
      const inserted = await client.query("INSERT INTO identities(provider,issuer,subject,user_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING user_id", [name, name, subject, attempt.link_user_id]);
      if (!inserted.rowCount) {
        const existing = await client.query("SELECT user_id FROM identities WHERE provider=$1 AND issuer=$2 AND subject=$3", [name, name, subject]);
        if (existing.rows[0]?.user_id !== attempt.link_user_id) throw new Error("Dieser Login ist bereits verknüpft");
      }
      return { userId: attempt.link_user_id };
    }
    if (identity.rowCount) return { userId: identity.rows[0].user_id };
    if (name === "google" && googleEmailIsAuthoritative(profile)) {
      const email = normalizeEmail(profile.email);
      if (!mayRegister(email)) throw new Error("Registrierung ist deaktiviert");
      const userId = randomUUID();
      // Do not link a Google identity to an existing account solely by email.
      await client.query("INSERT INTO users(id,email,email_verified) VALUES($1,$2,true)", [userId, email]);
      await client.query("INSERT INTO identities(provider,issuer,subject,user_id) VALUES($1,$1,$2,$3)", [name, subject, userId]);
      return { userId };
    }
    return { newIdentity: true };
  });
  if (!resolved.newIdentity) return resolved;
  const providerEmail = normalizeEmail(profile.email);
  if (!providerEmail) throw new Error("Anbieter hat keine verwendbare E-Mail-Adresse übermittelt");
  return { pending: await beginSocial(name, subject, providerEmail) };
}
