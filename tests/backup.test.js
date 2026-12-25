import test from "node:test";
import assert from "node:assert/strict";
import { exportBackup, parseBackup, readingRecord, writingRecord } from "../src/backup.js";

const reading = { id: "legacy-id", date: "2026-03-20", words: 100, status: "finished", title: "Test", fandom: "", ship: "", author: "", url: "", rating: null, notes: "", tropes: [] };
const writing = { id: "same-id", date: "2026-03-21", words: 50, project: "", fandom: "", chapter: "", notes: "" };

test("v1 export keeps original field shape and roundtrips", () => {
  const backup = exportBackup({ entries: [reading], goals: { 2026: 1000 }, theme: "light", customTropes: ["Time Loop"] }, { entries: [writing], goals: { 2026: 100 } }, new Date("2026-01-01T00:00:00Z"));
  assert.deepEqual(Object.keys(backup), ["version", "exportedAt", "entries", "goals", "theme", "customTropes", "customFandoms", "customShips", "writing"]);
  assert.deepEqual(parseBackup(backup), { entries: [reading], goals: { 2026: 1000 }, writing: { entries: [writing], goals: { 2026: 100 } }, customTropes: ["Time Loop"], customFandoms: [], customShips: [] });
});

test("saved fandoms and ships roundtrip without entries and are validated separately", () => {
  const backup = exportBackup({ entries: [], customFandoms: [" Snow ", "snow"], customShips: [" A & B ", "a & b"] }, { entries: [] });
  assert.deepEqual(parseBackup(backup).customFandoms, ["Snow"]);
  assert.deepEqual(parseBackup(backup).customShips, ["A & B"]);
  for (const invalid of ["one", [1], ["  "], ["a".repeat(161)]]) {
    assert.throws(() => parseBackup({ ...backup, customShips: invalid }));
    assert.throws(() => parseBackup({ ...backup, customFandoms: invalid }));
  }
});

test("old backups without writing and invalid entries", () => {
  assert.equal(parseBackup({ version: 1, entries: [reading] }).writing, null);
  assert.throws(() => parseBackup({ version: 1, entries: [{ ...reading, date: "2026-02-30" }] }));
  assert.throws(() => parseBackup({ version: 1, entries: [], writing: null }));
});

test("optional date ranges and reading formats survive backup roundtrips", () => {
  const updatedReading = { ...reading, endDate: "2026-03-25", format: "podfic" };
  const updatedWriting = { ...writing, endDate: "2026-04-02" };
  const backup = exportBackup({ entries: [updatedReading], goals: {}, theme: "dark" }, { entries: [updatedWriting], goals: {} });
  assert.deepEqual(parseBackup(backup).entries, [updatedReading]);
  assert.deepEqual(parseBackup(backup).writing.entries, [updatedWriting]);
  assert.equal(readingRecord({ ...reading, format: "read" }).format, "read");
  assert.deepEqual(readingRecord({ ...reading, endDate: "", format: "" }), reading);
  assert.deepEqual(writingRecord({ ...writing, endDate: "" }), writing);
});

test("reject invalid date ranges and unknown formats", () => {
  for (const endDate of ["2026-02-30", "2026-03-19", 42]) {
    assert.equal(readingRecord({ ...reading, endDate }), null);
    assert.equal(writingRecord({ ...writing, endDate }), null);
  }
  assert.ok(readingRecord({ ...reading, endDate: reading.date }));
  assert.equal(readingRecord({ ...reading, format: "other" }), null);
  assert.throws(() => parseBackup({ version: 1, entries: [{ ...reading, endDate: "2026-03-19" }] }));
});

test("paused reading status survives backups alongside the existing statuses", () => {
  for (const status of ["finished", "partial", "paused", "reread", "dnf"]) {
    const entry = { ...reading, status };
    assert.deepEqual(readingRecord(entry), entry);
    assert.deepEqual(parseBackup({ version: 1, entries: [entry] }).entries, [entry]);
  }
  assert.equal(readingRecord({ ...reading, status: "unknown" }), null);
});

test("custom tropes are trimmed, deduplicated and retained by reading backups", () => {
  const entry = { ...reading, tropes: [" Slow Burn ", "Enemies to Lovers", "slow burn"] };
  assert.deepEqual(readingRecord(entry).tropes, ["Slow Burn", "Enemies to Lovers"]);
  const backup = { version: 1, entries: [entry], customTropes: ["My trope", " my TROPE "] };
  assert.deepEqual(parseBackup(backup).entries[0].tropes, ["Slow Burn", "Enemies to Lovers"]);
  assert.deepEqual(parseBackup(backup).customTropes, ["My trope"]);
  assert.equal(readingRecord({ ...reading, tropes: "Slow Burn" }), null);
  assert.equal(readingRecord({ ...reading, tropes: Array.from({ length: 101 }, (_, index) => `Trope ${index}`) }), null);
  assert.throws(() => parseBackup({ version: 1, entries: [], customTropes: [""] }));
  assert.throws(() => parseBackup({ version: 1, entries: [], customTropes: Array.from({ length: 51 }, (_, index) => `Custom ${index}`) }));
});

test("writing status is optional and survives backups", () => {
  for (const status of ["active", "finished"]) {
    const entry = { ...writing, endDate: "2026-03-22", status };
    assert.deepEqual(writingRecord(entry), entry);
    assert.deepEqual(parseBackup({ version: 1, entries: [], writing: { entries: [entry] } }).writing.entries, [entry]);
  }
  assert.deepEqual(writingRecord({ ...writing, status: "" }), writing);
  assert.equal(writingRecord({ ...writing, status: "paused" }), null);
});
