"use strict";
const error = document.querySelector("#login-error");
if (new URLSearchParams(location.search).has("error")) error.textContent = "Die Anmeldung war nicht erfolgreich oder die Registrierung ist geschlossen.";
document.querySelector("#login-form").addEventListener("submit", async event => {
  event.preventDefault();
  error.textContent = "";
  const body = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const response = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error("Anmeldung fehlgeschlagen.");
    location.href = "/";
  } catch {
    error.textContent = "Anmeldung fehlgeschlagen. Bitte Zugangsdaten prüfen.";
  }
});
fetch("/api/auth/providers").then(response => response.json()).then(({ providers }) => {
  const names = { google: "Google", microsoft: "Microsoft", facebook: "Facebook" };
  for (const name of providers) {
    const link = document.createElement("a");
    link.className = "secondary login-provider";
    link.href = `/auth/${name}`;
    link.textContent = `Mit ${names[name]} anmelden`;
    document.querySelector("#providers").append(link);
  }
}).catch(() => { error.textContent = "Anmeldeanbieter konnten nicht geladen werden."; });
