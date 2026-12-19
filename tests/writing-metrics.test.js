import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../public/writing-metrics.js", import.meta.url), "utf8");
const context = {};
runInNewContext(source, context);
const calculate = context.calculateWritingMetrics;
const calculateWrapped = context.calculateWrappedWritingMetrics;

test("range totals are assigned to their end months while all period days count", () => {
  const result = calculateWrapped([
    { date: "2026-11-20", endDate: "2026-12-09", words: 31584, project: "Call it what you want" },
    { date: "2026-11-04", endDate: "2026-11-15", words: 19525, project: "Not a Contract" }
  ], 2026);

  assert.ok(Math.abs(result.words - 51109) < 1e-8);
  assert.equal(result.days, 32);
  assert.equal(Math.round(result.words / result.days), 1597);
  assert.equal(result.bestDay, 0);
  assert.equal(Math.round(result.months[10]), 19525);
  assert.equal(Math.round(result.months[11]), 31584);
  assert.equal(result.entries, 2);
});

test("overlapping ranges count shared active dates once and assign totals by end date", () => {
  const result = calculateWrapped([
    { date: "2026-06-01", endDate: "2026-06-02", words: 100, project: "A" },
    { date: "2026-06-02", endDate: "2026-06-03", words: 60, project: "B" }
  ], 2026);

  assert.equal(result.words, 160);
  assert.equal(result.days, 3);
  assert.equal(result.bestDay, 0);
  assert.equal(Math.round(result.months[5]), 160);
});

test("a range crossing a year assigns words to its end year but counts in-year period days", () => {
  const entry = [{ date: "2026-12-31", endDate: "2027-01-01", words: 100, project: "Across years" }];
  const year2026 = calculateWrapped(entry.filter(r => Number((r.endDate || r.date).slice(0, 4)) === 2026), 2026);
  const year2027 = calculateWrapped(entry.filter(r => Number((r.endDate || r.date).slice(0, 4)) === 2027), 2027);

  assert.equal(year2026.words, 0);
  assert.equal(year2027.words, 100);
  assert.equal(year2026.days, 0);
  assert.equal(year2027.days, 1);
});

test("single-day sessions determine the recorded daily maximum", () => {
  const result = calculateWrapped([
    { date: "2026-03-04", words: 1200, project: "A" },
    { date: "2026-03-04", words: 800, project: "B" },
    { date: "2026-03-01", endDate: "2026-03-03", words: 9000, project: "C" }
  ], 2026);

  assert.equal(result.days, 4);
  assert.equal(result.bestDay, 2000);
  assert.equal(result.words, 11000);
  assert.equal(result.months[2], 11000);
});

test("the writing tracker keeps its existing evenly distributed range metrics", () => {
  const result = calculate([
    { date: "2026-11-20", endDate: "2026-12-09", words: 31584, project: "Range" }
  ], 2026);

  assert.ok(Math.abs(result.words - 31584) < 1e-8);
  assert.equal(result.days, 20);
  assert.ok(Math.round(result.months[10]) > Math.round(result.months[11]));
});
