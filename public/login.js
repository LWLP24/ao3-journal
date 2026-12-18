"use strict";
const error = document.querySelector("#login-error");
if (new URLSearchParams(location.search).has("error")) error.textContent = "Anmeldung nicht möglich. Prüfe die Registrierungsfreigabe. Falls bereits ein Konto existiert, melde dich damit an und verknüpfe den Anbieter in den Einstellungen.";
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
  for (const name of ["google", "facebook", "microsoft"]) {
    if (!providers.includes(name)) continue;
    const link = document.createElement("a");
    link.className = "login-provider";
    link.href = `/auth/${name}`;
    link.setAttribute("aria-label", `Mit ${names[name]} anmelden`);
    link.title = `Mit ${names[name]} anmelden`;
    const icon = document.createElement("img");
    icon.src = `/assets/${name}.svg`;
    icon.alt = "";
    icon.width = 28;
    icon.height = 28;
    link.append(icon);
    document.querySelector("#providers").append(link);
  }
  document.querySelector("#sso-section").hidden = !document.querySelector("#providers").hasChildNodes();
}).catch(() => { error.textContent = "Anmeldeanbieter konnten nicht geladen werden."; });
