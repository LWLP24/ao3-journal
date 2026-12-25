"use strict";
const assetVersion = document.querySelector('meta[name="app-version"]')?.content || "dev";

async function loadScript(source) {
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${source}?v=${encodeURIComponent(assetVersion)}`;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function bootstrap() {
  const response = await fetch("/api/journal", { cache: "no-store" });
  if (response.status === 401) {
    location.href = "/login.html";
    return;
  }
  if (!response.ok) throw new Error("Daten konnten nicht geladen werden.");
  window.initialJournal = await response.json();
  await loadScript("/app.js");
  await loadScript("/writing-metrics.js");
  await loadScript("/writing.js");
  const [available, account] = await Promise.all([
    fetch("/api/auth/providers").then(r => r.json()),
    fetch("/api/me").then(r => r.json())
  ]);
  const names = { google: "Google", microsoft: "Microsoft", facebook: "Facebook" };
  if (account.admin) document.querySelector("#admin-link").classList.remove("hidden");
  if (account.seasonMode && account.seasonMode !== "off") {
    import(`/seasons.js?v=${encodeURIComponent(assetVersion)}`)
      .then(({ startSeasons }) => startSeasons(account.seasonMode))
      .catch(() => console.warn("Jahreszeiten konnten nicht geladen werden."));
  }
  for (const name of available.providers) {
    if (account.providers.includes(name)) continue;
    const button = document.createElement("button");
    button.className = "secondary";
    button.textContent = `${names[name]} verknüpfen`;
    button.addEventListener("click", async () => {
      try {
        const response = await fetch(`/auth/${name}/link`, { method: "POST" });
        if (!response.ok) throw new Error();
        location.href = (await response.json()).url;
      } catch {
        alert("Verknüpfung konnte nicht gestartet werden.");
      }
    });
    document.querySelector("#account-providers").append(button);
  }
  document.querySelector("#logout").addEventListener("click", async () => {
    const response = await fetch("/api/logout", { method: "POST" });
    if (response.ok) location.href = "/login.html";
    else alert("Abmeldung fehlgeschlagen.");
  });
}

bootstrap().catch(() => {
  document.body.textContent = "Die Anwendung konnte nicht geladen werden. Bitte überprüfe die Verbindung und lade die Seite erneut.";
});
