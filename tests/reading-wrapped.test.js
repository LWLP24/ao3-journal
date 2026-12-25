import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../public/app.js", import.meta.url), "utf8");

// Run the same initial render as the journal. Keep the written markup for each element.
function renderTropes(entries) {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", options: [], style: {}, classList: { add() {}, toggle() {} },
      addEventListener() {}, setAttribute() {}, reset() {}, querySelectorAll: () => []
    });
    return nodes.get(id);
  }
  const reading = { entries, theme: "dark", goals: {}, revision: 0 };
  runInNewContext(source, {
    window: { initialJournal: { reading } },
    document: {
      getElementById: element, querySelector: element, querySelectorAll: () => [],
      documentElement: { dataset: {} }
    }
  });
  return element("trope-rank").innerHTML;
}

test("Wrapped labels the bars with this year's trope names and entry counts", () => {
  const year = new Date().getFullYear();
  const entry = { date: `${year}-01-01`, status: "finished", words: 100, fandom: "", ship: "", author: "", rating: null };
  const html = renderTropes([
    { ...entry, tropes: ["Slow Burn", "Snow & <Ice>"] },
    { ...entry, tropes: ["slow burn"] },
    { ...entry, date: `${year - 1}-12-31`, tropes: ["Previously"] }
  ]);
  assert.match(html, /<span>Slow Burn<\/span><strong>2 Einträge<\/strong>/);
  assert.match(html, /<span>Snow &amp; &lt;Ice&gt;<\/span><strong>1 Eintrag<\/strong>/);
  assert.match(html, /aria-label="Snow &amp; &lt;Ice&gt;: 1 Eintrag"/);
  assert.doesNotMatch(html, /Previously|undefined|<Ice>/);
  assert.match(renderTropes([]), /Noch keine Tropes ausgewählt/);
});
