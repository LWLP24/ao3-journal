import test from "node:test";
import assert from "node:assert/strict";
import { resolveSeason } from "../public/seasons.js";

test("automatic seasons change at local midnight, including after leap day", () => {
  for (const [month, before, after] of [
    [2, "winter", "spring"], [5, "spring", "summer"], [8, "summer", "autumn"],
    [11, "autumn", "winter"], [12, "winter", "winter"]
  ]) {
    const date = new Date(2028, month, 1);
    assert.equal(resolveSeason("auto", new Date(date.getTime() - 1)), before);
    assert.equal(resolveSeason("auto", date), after);
  }
});

test("manual seasons and off do not depend on today's date", () => {
  for (const mode of ["off", "spring", "summer", "autumn", "winter"]) {
    for (let month = 0; month < 12; month++) {
      assert.equal(resolveSeason(mode, new Date(2026, month, 15)), mode);
    }
  }
});
