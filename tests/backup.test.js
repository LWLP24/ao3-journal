import test from "node:test";
import assert from "node:assert/strict";
import { exportBackup, parseBackup } from "../src/backup.js";

const reading = { id: "legacy-id", date: "2026-03-20", words: 100, status: "finished", title: "Test", fandom: "", ship: "", author: "", url: "", rating: null, notes: "" };
const writing = { id: "same-id", date: "2026-03-21", words: 50, project: "", fandom: "", chapter: "", notes: "" };

test("v1 export keeps original field shape and roundtrips", () => {
  const backup = exportBackup({ entries: [reading], goals: { 2026: 1000 }, theme: "light" }, { entries: [writing], goals: { 2026: 100 } }, new Date("2026-01-01T00:00:00Z"));
  assert.deepEqual(Object.keys(backup), ["version", "exportedAt", "entries", "goals", "theme", "writing"]);
  assert.deepEqual(parseBackup(backup), { entries: [reading], goals: { 2026: 1000 }, writing: { entries: [writing], goals: { 2026: 100 } } });
});

test("old backups without writing and invalid entries", () => {
  assert.equal(parseBackup({ version: 1, entries: [reading] }).writing, null);
  assert.throws(() => parseBackup({ version: 1, entries: [{ ...reading, date: "2026-02-30" }] }));
  assert.throws(() => parseBackup({ version: 1, entries: [], writing: null }));
});
