"use strict";
const message = document.querySelector("#message");
const seasons = document.querySelector("#season-options");
const seasonStatus = document.querySelector("#season-status");
const seasonDescriptions = {
  off: "Keine Animation auf der Übersicht.",
  spring: "Ein Schmetterling lässt die Wiese aufblühen.",
  summer: "Ein kleines Segelboot fährt über die Wellen.",
  autumn: "Ein Drachen fliegt durch den Herbstwind.",
  winter: "Aus Schneekugeln entsteht ein Schneemann."
};
let savedMode, resolveSeason;

function describeSeason() {
  if (savedMode !== "auto") return seasonDescriptions[savedMode];
  const active = resolveSeason(savedMode);
  const title = seasons.querySelector(`[value="${active}"]`).parentElement.textContent.trim();
  return `Aktuell: ${title}. Automatischer Wechsel am 1. März, Juni, September und Dezember nach lokalem Datum.`;
}

async function loadSeasonSetting() {
  const response = await fetch("/api/me");
  if (!response.ok) throw new Error();
  const account = await response.json();
  if (!account.admin) return;
  const version = document.querySelector('meta[name="app-version"]').content;
  ({ resolveSeason } = await import(`/seasons.js?v=${encodeURIComponent(version)}`));
  savedMode = account.seasonMode;
  seasons.querySelector(`[value="${savedMode}"]`).checked = true;
  seasonStatus.textContent = describeSeason();
  seasons.disabled = false;
}

seasons.addEventListener("change", async event => {
  const mode = event.target.value;
  const keepFocus = event.target.matches(":focus-visible");
  seasons.disabled = true;
  seasonStatus.textContent = "Wird gespeichert …";
  try {
    const response = await fetch("/api/admin/season", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode })
    });
    if (!response.ok) throw new Error();
    savedMode = mode;
    seasonStatus.textContent = `Gespeichert. ${describeSeason()}`;
  } catch {
    seasons.querySelector(`[value="${savedMode}"]`).checked = true;
    seasonStatus.textContent = "Änderung fehlgeschlagen. Bitte lade die Seite neu.";
  } finally {
    seasons.disabled = false;
    if (keepFocus) seasons.querySelector(":checked").focus();
  }
});

loadSeasonSetting().catch(() => { seasonStatus.textContent = "Einstellung konnte nicht geladen werden."; });

async function loadUsers() {
  const response = await fetch("/api/admin/users");
  if (response.status === 401) { location.href = "/login.html"; return; }
  if (!response.ok) { document.querySelector("main").textContent = "Kein Zugriff auf die Administration."; return; }
  const { users } = await response.json();
  const list = document.querySelector("#users");
  list.replaceChildren();
  for (const user of users) {
    const row = document.createElement("article");
    row.className = "record";
    const label = document.createElement("span");
    const identity = user.username && user.email && user.username !== user.email ? `${user.username} (${user.email})` : user.username || user.email || user.id;
    label.textContent = `${identity} – ${user.active ? "aktiv" : "gesperrt"}`;
    const button = document.createElement("button");
    button.className = "secondary";
    button.textContent = user.active ? "Sperren" : "Aktivieren";
    button.addEventListener("click", async () => {
      if (!confirm(`${label.textContent}: Status ändern?`)) return;
      const result = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/active`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ active: !user.active }) });
      if (result.ok) await loadUsers();
      else alert("Status konnte nicht geändert werden. Das eigene Konto kann nicht gesperrt werden.");
    });
    row.append(label, button);
    list.append(row);
  }
}
document.querySelector("#create-user").addEventListener("submit", async event => {
  event.preventDefault();
  const response = await fetch("/api/admin/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: document.querySelector("#username").value, email: document.querySelector("#email").value, password: document.querySelector("#password").value }) });
  if (response.ok) {
    event.target.reset();
    message.textContent = "Konto angelegt.";
    await loadUsers();
  } else message.textContent = "Konto konnte nicht angelegt werden. Benutzername, E-Mail und Passwort prüfen.";
});
loadUsers().catch(() => { message.textContent = "Administration konnte nicht geladen werden."; });
