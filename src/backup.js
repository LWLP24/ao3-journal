// Compatibility boundary for the original version-1 journal backup.
import { randomUUID } from "node:crypto";

const statuses = new Set(["finished", "partial", "paused", "reread", "dnf"]);
const formats = new Set(["read", "podfic"]);
const writingStatuses = new Set(["active", "finished"]);
const clean = (value, max) => String(value ?? "").trim().slice(0, max);
const validWords = n => Number.isSafeInteger(n) && n >= 1 && n <= 1000000000;
function cleanNames(value, maxLength, maxCount = Infinity) {
  if (!Array.isArray(value) || value.length > maxCount) return null;
  const result = [], seen = new Set();
  for (const item of value) {
    if (typeof item !== "string" || !item.trim() || item.trim().length > maxLength) return null;
    const name = item.trim(), key = name.toLocaleLowerCase("de-DE");
    if (!seen.has(key)) {
      result.push(name);
      seen.add(key);
    }
  }
  return result;
}
export const cleanTropeNames = (value = [], maxCount = 100) => cleanNames(value, 80, maxCount);
export function cleanSuggestions(value) {
  const customFandoms = cleanNames(value.customFandoms ?? [], 160);
  const customShips = cleanNames(value.customShips ?? [], 160);
  if (!customFandoms || !customShips) throw new Error("Ungültige Fandoms oder Ships");
  return { customFandoms, customShips };
}
const validDate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};
const safeUrl = value => {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};

export function readingRecord(r) {
  if (!r || typeof r !== "object" || !validDate(r.date) || !validWords(r.words) || !statuses.has(r.status)) return null;
  if (r.endDate != null && r.endDate !== "" && (!validDate(r.endDate) || r.endDate < r.date)) return null;
  if (r.format != null && r.format !== "" && !formats.has(r.format)) return null;
  const tropes = cleanTropeNames(r.tropes ?? []);
  if (!tropes) return null;
  return {
    id: clean(r.id, 150) || randomUUID(), date: r.date, words: r.words, status: r.status,
    ...(r.endDate ? { endDate: r.endDate } : {}), ...(r.format ? { format: r.format } : {}),
    title: clean(r.title, 300), fandom: clean(r.fandom, 160), ship: clean(r.ship, 160),
    author: clean(r.author, 160), url: safeUrl(r.url),
    rating: [1, 2, 3, 4, 5].includes(Number(r.rating)) ? Number(r.rating) : null,
    notes: clean(r.notes, 3000), tropes
  };
}

export function writingRecord(r) {
  if (!r || typeof r !== "object" || !validDate(r.date) || !validWords(r.words)) return null;
  if (r.endDate != null && r.endDate !== "" && (!validDate(r.endDate) || r.endDate < r.date)) return null;
  if (r.status != null && r.status !== "" && !writingStatuses.has(r.status)) return null;
  return {
    id: clean(r.id, 150) || randomUUID(), date: r.date, words: r.words,
    ...(r.endDate ? { endDate: r.endDate } : {}), ...(r.status ? { status: r.status } : {}),
    project: clean(r.project, 300), fandom: clean(r.fandom, 160),
    chapter: clean(r.chapter, 160), notes: clean(r.notes, 3000)
  };
}

export function cleanGoals(goals) {
  const result = {};
  if (goals && typeof goals === "object" && !Array.isArray(goals)) {
    for (const [year, value] of Object.entries(goals)) {
      if (/^\d{4}$/.test(year) && validWords(value)) result[year] = value;
    }
  }
  return result;
}

function records(entries, cleanRecord) {
  if (!Array.isArray(entries)) throw new Error("Ungültige Einträge");
  const result = entries.map(cleanRecord);
  if (result.some(r => !r)) throw new Error("Ungültige Einträge");
  return result;
}

export function parseBackup(value) {
  if (!value || value.version !== 1) throw new Error("Ungültiges Backup");
  const reading = records(value.entries, readingRecord);
  let writing = null;
  if (value.writing !== undefined) {
    if (!value.writing || typeof value.writing !== "object") throw new Error("Ungültige Schreibeinträge");
    writing = { entries: records(value.writing.entries, writingRecord), goals: cleanGoals(value.writing.goals) };
  }
  const customTropes = cleanTropeNames(value.customTropes ?? [], 50);
  if (!customTropes) throw new Error("Ungültige eigene Tropes");
  return { entries: reading, goals: cleanGoals(value.goals), writing, customTropes, ...cleanSuggestions(value) };
}

export function exportBackup(reading, writing, now = new Date()) {
  return {
    version: 1, exportedAt: now.toISOString(), entries: reading.entries,
    goals: reading.goals, theme: reading.theme, customTropes: reading.customTropes || [],
    customFandoms: reading.customFandoms || [], customShips: reading.customShips || [],
    writing: { entries: writing.entries, goals: writing.goals }
  };
}
