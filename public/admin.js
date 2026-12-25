"use strict";
const message = document.querySelector("#message");
const christmasSwitch = document.querySelector("#christmas-enabled");
const christmasStatus = document.querySelector("#christmas-status");

async function loadChristmasSetting() {
  const response = await fetch("/api/me");
  if (!response.ok) throw new Error();
  const account = await response.json();
  if (!account.admin || typeof account.christmasEnabled !== "boolean") return;
  christmasSwitch.checked = account.christmasEnabled;
  christmasSwitch.disabled = false;
}

christmasSwitch.addEventListener("change", async () => {
  const enabled = christmasSwitch.checked;
  christmasSwitch.disabled = true;
  christmasStatus.textContent = "Wird gespeichert …";
  try {
    const response = await fetch("/api/admin/christmas", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled })
    });
    if (!response.ok) throw new Error();
    christmasStatus.textContent = enabled ? "Weihnachtsmodus aktiviert." : "Weihnachtsmodus deaktiviert.";
  } catch {
    christmasSwitch.checked = !enabled;
    christmasStatus.textContent = "Änderung fehlgeschlagen. Bitte lade die Seite neu.";
  } finally {
    christmasSwitch.disabled = false;
  }
});

loadChristmasSetting().catch(() => { christmasStatus.textContent = "Einstellung konnte nicht geladen werden."; });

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
