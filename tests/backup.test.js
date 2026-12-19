import test from "node:test";
import assert from "node:assert/strict";
import { exportBackup, parseBackup, readingRecord, writingRecord } from "../src/backup.js";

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
