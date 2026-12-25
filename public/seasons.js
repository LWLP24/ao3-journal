// Meteorological seasons in the northern hemisphere, using the visitor's local date.
export function resolveSeason(mode, date = new Date()) {
  if (mode !== "auto") return mode;
  const month = date.getMonth();
  if (month < 2 || month === 11) return "winter";
  if (month < 5) return "spring";
  if (month < 8) return "summer";
  return "autumn";
}

export function startSeasons(mode) {
  const header = document.querySelector(".pagehead");
  const version = new URL(import.meta.url).search;
  let dispose, timer;
  async function update() {
    if (mode === "auto") {
      clearTimeout(timer);
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(update, midnight.getTime() - Date.now() + 100);
    }
    const season = resolveSeason(mode);
    if (header.dataset.season === season) return;
    try {
      const module = await import((season === "winter" ? "/christmas.js" : "/season-art.js") + version);
      if (header.dataset.season === season || resolveSeason(mode) !== season) return;
      dispose?.();
      header.dataset.season = season;
      dispose = season === "winter" ? null : module.mountScene(header, season);
    } catch (error) {
      delete header.dataset.season;
      console.warn("Jahreszeit konnte nicht geladen werden.", error);
    }
  }
  if (mode === "auto") {
    document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });
  }
  update();
}
