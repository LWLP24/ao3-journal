import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../public/writing-metrics.js", import.meta.url), "utf8");
const context = {};
runInNewContext(source, context);
const calculate = context.calculateWritingMetrics;

test("range entries contribute their word totals across inclusive calendar days", () => {
  const result = calculate([
    { date: "2026-11-20", endDate: "2026-12-09", words: 31584, project: "Call it what you want" },
    { date: "2026-11-04", endDate: "2026-11-15", words: 19525, project: "Not a Contract" }
  ], 2026);

  assert.ok(Math.abs(result.words - 51109) < 1e-8);
  assert.equal(result.days, 32);
  assert.equal(Math.round(result.words / result.days), 1597);
  assert.equal(Math.round(result.bestDay), 1627);
  assert.equal(Math.round(result.months[10]), 36896);
  assert.equal(Math.round(result.months[11]), 14213);
  assert.equal(result.entries, 2);
});

test("overlapping ranges count shared dates once but add both entries' words", () => {
  const result = calculate([
    { date: "2026-06-01", endDate: "2026-06-02", words: 100, project: "A" },
    { date: "2026-06-02", endDate: "2026-06-03", words: 60, project: "B" }
  ], 2026);

  assert.equal(result.words, 160);
  assert.equal(result.days, 3);
  assert.equal(Math.round(result.bestDay), 80);
  assert.equal(Math.round(result.months[5]), 160);
});

test("a range crossing a year is prorated into each selected year", () => {
  const entry = [{ date: "2026-12-31", endDate: "2027-01-01", words: 100, project: "Across years" }];
  const year2026 = calculate(entry, 2026);
  const year2027 = calculate(entry, 2027);

  assert.equal(year2026.words, 50);
  assert.equal(year2027.words, 50);
  assert.equal(year2026.days, 1);
  assert.equal(year2027.days, 1);
});
