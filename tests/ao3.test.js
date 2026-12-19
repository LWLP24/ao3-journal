import test from "node:test";
import assert from "node:assert/strict";
import { Ao3Error, canonicalWorkUrl, createAo3Fetcher, parseWorkMetadata } from "../src/ao3.js";

// Minimal, fictional markup following the public AO3 work-header structure.
const work = `<!doctype html><div id="main" class="works-show region">
  <dl class="work meta group">
    <dd class="fandom tags"><ul><li><a class="tag">Example &amp; Fandom</a></li><li><a class="tag">Second</a></li></ul></dd>
    <dd class="relationship tags"><ul><li><a class="tag">A/B</a></li><li><a class="tag">C/D</a></li></ul></dd>
    <dd class="stats"><dl class="stats"><dd class="words">12,345</dd></dl></dd>
  </dl>
  <div id="workskin"><div class="preface group">
    <h2 class="title heading">A &amp; B</h2><h3 class="byline heading"><a rel="author">Writer</a></h3>
  </div><div id="chapters">`;

test("AO3 links are restricted to canonical work URLs", () => {
  assert.equal(canonicalWorkUrl("https://archiveofourown.org/works/123/chapters/456?view_adult=true#work"), "https://archiveofourown.org/works/123");
  assert.equal(canonicalWorkUrl("https://www.archiveofourown.org/works/123/"), "https://archiveofourown.org/works/123");
  for (const url of ["https://archiveofourown.org.evil.test/works/123", "http://localhost/works/123", "https://archiveofourown.org@evil.test/works/123", "https://name@archiveofourown.org/works/123", "https://archiveofourown.org:444/works/123", "https://archiveofourown.org/works/123/comments", "https://archiveofourown.org/works/0", "not-a-url"]) {
    assert.throws(() => canonicalWorkUrl(url), Ao3Error);
  }
});

test("parse public metadata without needing the story body", () => {
  assert.deepEqual(parseWorkMetadata(work), { title: "A & B", author: "Writer", fandom: "Example & Fandom", ship: "A/B", words: 12345 });
  assert.throws(() => parseWorkMetadata("<html><title>Login</title></html>"), Ao3Error);
  assert.equal(parseWorkMetadata(work.replace("12,345", "unknown")).words, null);
});

test("lookup uses only canonical AO3, refuses redirects, and respects cooldown", async () => {
  let time = 100000, count = 0, mode = "ok";
  const lookup = createAo3Fetcher({
    now: () => time,
    fetchImpl: async (url, options) => {
      count++;
      assert.equal(url, "https://archiveofourown.org/works/123");
      assert.equal(options.redirect, "manual");
      assert.ok(options.signal);
      if (mode === "redirect") return new Response(null, { status: 302, headers: { location: "http://localhost/" } });
      if (mode === "limited") return new Response(null, { status: 429 });
      return new Response(work, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
  });
  const result = await lookup("https://archiveofourown.org/works/123?x=1");
  assert.equal(result.words, 12345);
  await assert.rejects(lookup("https://archiveofourown.org/works/123"), { status: 429 });
  assert.equal(count, 1);
  time += 5000; mode = "redirect";
  await assert.rejects(lookup("https://archiveofourown.org/works/123"), { status: 502 });
  time += 5000; mode = "limited";
  await assert.rejects(lookup("https://archiveofourown.org/works/123"), { status: 429 });
  time += 59999;
  await assert.rejects(lookup("https://archiveofourown.org/works/123"), { status: 429 });
  assert.equal(count, 3);
});

test("lookup rejects oversized responses", async () => {
  const lookup = createAo3Fetcher({ fetchImpl: async () => new Response("x".repeat(1024 * 1024 + 1), { headers: { "content-type": "text/html" } }) });
  await assert.rejects(lookup("https://archiveofourown.org/works/123"), { status: 502 });
});

test("lookup stops reading before the story text", async () => {
  let cancelled = false;
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(work)); },
    cancel() { cancelled = true; }
  });
  const lookup = createAo3Fetcher({ fetchImpl: async () => new Response(body, { headers: { "content-type": "text/html" } }) });
  assert.equal((await lookup("https://archiveofourown.org/works/123")).title, "A & B");
  assert.equal(cancelled, true);
});
