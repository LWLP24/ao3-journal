// Admission lists grant registration exceptions, not automatic account linking.
export function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(email) ? email : null;
}

function list(value) {
  return new Set((value || "").split(",").map(normalizeEmail).filter(Boolean));
}

export function mayRegister(email) {
  const normalized = normalizeEmail(email);
  return !!normalized && (process.env.ALLOW_REGISTRATION === "true" || list(process.env.ALLOWED_EMAILS).has(normalized) || list(process.env.ADMIN_EMAILS).has(normalized));
}

export function isAdmin(user) {
  return !!user?.email_verified && user.active === true && list(process.env.ADMIN_EMAILS).has(normalizeEmail(user.email));
}

// Google is authoritative for Gmail and Google-hosted Workspace addresses.
// Other email domains may have changed owner since Google first verified them.
export function googleEmailIsAuthoritative(profile) {
  const email = normalizeEmail(profile?.email);
  if (!email || profile.email_verified !== true) return false;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (domain === "gmail.com") return true;
  return typeof profile.hd === "string" && profile.hd.toLowerCase() === domain;
}
