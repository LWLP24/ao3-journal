import { parse } from "parse5";

const origin = "https://archiveofourown.org";
const maxBytes = 1024 * 1024;
const timeoutMs = 10000;
const requestIntervalMs = 5000;

export class Ao3Error extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function canonicalWorkUrl(input) {
  if (typeof input !== "string" || input.length > 1500) throw new Ao3Error(400, "Bitte einen gültigen AO3-Werk-Link eingeben.");
  let url;
  try { url = new URL(input.trim()); }
  catch { throw new Ao3Error(400, "Bitte einen gültigen AO3-Werk-Link eingeben."); }
  if (!["http:", "https:"].includes(url.protocol) || !["archiveofourown.org", "www.archiveofourown.org"].includes(url.hostname) || url.username || url.password || url.port) {
    throw new Ao3Error(400, "Bitte einen gültigen AO3-Werk-Link eingeben.");
  }
  const match = /^\/works\/([0-9]{1,20})(?:\/chapters\/[0-9]{1,20})?\/?$/.exec(url.pathname);
  if (!match || /^0+$/.test(match[1])) throw new Ao3Error(400, "Bitte einen Link zu einem AO3-Werk oder Kapitel eingeben.");
  return `${origin}/works/${match[1]}`;
}

function nodes(root) {
  const result = [], stack = [root];
  while (stack.length) {
    const node = stack.pop();
    result.push(node);
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  return result;
}

const attribute = (node, name) => node.attrs?.find(attr => attr.name === name)?.value || "";
const hasClass = (node, name) => attribute(node, "class").split(/\s+/).includes(name);
const text = node => nodes(node).filter(n => n.nodeName === "#text").map(n => n.value).join("").replace(/\s+/g, " ").trim();
const find = (root, predicate) => nodes(root).find(predicate);

export function parseWorkMetadata(html) {
  const document = parse(html);
  const main = find(document, n => attribute(n, "id") === "main" && hasClass(n, "works-show"));
  const metadata = main && find(main, n => n.tagName === "dl" && hasClass(n, "work") && hasClass(n, "meta"));
  const preface = main && find(main, n => n.tagName === "div" && hasClass(n, "preface"));
  const titleNode = preface && find(preface, n => n.tagName === "h2" && hasClass(n, "title"));
  const byline = preface && find(preface, n => n.tagName === "h3" && hasClass(n, "byline"));
  if (!metadata || !titleNode || !byline) throw new Ao3Error(422, "AO3 zeigt keine öffentlich lesbaren Werkdaten. Das Werk ist möglicherweise eingeschränkt oder benötigt eine Bestätigung.");
  const tag = name => {
    const group = find(metadata, n => n.tagName === "dd" && hasClass(n, name));
    const link = group && find(group, n => n.tagName === "a" && hasClass(n, "tag"));
    return link ? text(link).slice(0, 160) : "";
  };
  const wordNode = find(metadata, n => n.tagName === "dd" && hasClass(n, "words"));
  const rawWords = wordNode ? text(wordNode) : "";
  const words = /^[\d,\s]+$/.test(rawWords) ? Number(rawWords.replace(/[,\s]/g, "")) : null;
  const author = find(byline, n => n.tagName === "a" && attribute(n, "rel").split(/\s+/).includes("author"));
  return {
    title: text(titleNode).slice(0, 300),
    author: (author ? text(author) : text(byline)).slice(0, 160),
    fandom: tag("fandom"),
    ship: tag("relationship"),
    words: Number.isSafeInteger(words) && words >= 1 && words <= 1000000000 ? words : null
  };
}

// Only fetch the canonical public AO3 work URL, never user-provided hosts or redirects.
export function createAo3Fetcher({ fetchImpl = fetch, now = Date.now } = {}) {
 let nextRequestAt = 0;
 let inFlight = false;
 return async function fetchAo3Metadata(input) {
  const url = canonicalWorkUrl(input);
  if (inFlight || now() < nextRequestAt) throw new Ao3Error(429, "Bitte vor dem nächsten AO3-Abruf kurz warten.");
  inFlight = true;
  nextRequestAt = now() + requestIntervalMs;
  try {
    const response = await fetchImpl(url, {
      redirect: "manual", signal: AbortSignal.timeout(timeoutMs),
      headers: { "accept": "text/html", "user-agent": "JuuReadingJournal/0.3.0 (personal journal metadata lookup)" }
    });
    if (response.status === 429) {
      await response.body?.cancel();
      nextRequestAt = now() + 60000;
      throw new Ao3Error(429, "AO3 begrenzt gerade Anfragen. Bitte später erneut versuchen.");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Ao3Error(502, "AO3 ist nicht erreichbar oder das Werk ist nicht öffentlich verfügbar.");
    }
    if (!response.headers.get("content-type")?.toLowerCase().startsWith("text/html") || !response.body) {
      await response.body?.cancel();
      throw new Ao3Error(502, "AO3 hat keine lesbare Werkseite zurückgegeben.");
    }
    const decoder = new TextDecoder(), chunks = [];
    let size = 0, html = "";
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new Ao3Error(502, "Die AO3-Werkseite ist zu groß zum Einlesen.");
      chunks.push(decoder.decode(chunk, { stream: true }));
      // The work header precedes the chapter text; do not download the full fic.
      if (chunks.join("").includes('id="chapters"')) break;
    }
    html = chunks.join("") + decoder.decode();
    return { url, ...parseWorkMetadata(html) };
  } catch (error) {
    if (error instanceof Ao3Error) throw error;
    throw new Ao3Error(502, "AO3 ist momentan nicht erreichbar. Bitte später erneut versuchen.");
  } finally {
    inFlight = false;
  }
 };
}

export const fetchAo3Metadata = createAo3Fetcher();
