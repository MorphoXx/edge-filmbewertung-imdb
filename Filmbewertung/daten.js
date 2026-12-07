"use strict";

const ratingsURL = "https://datasets.imdbws.com/title.ratings.tsv.gz";
const day = 24 * 60 * 60 * 1000;
const cacheName = "filmbewertung-v1";
const matches = new Map();
const running = new Map();
let snapshot = null;
let loading = null;
let wikiRetryAt = 0;

async function wikidata(params) {
  if (Date.now() < wikiRetryAt) throw new Error("Wikidata bittet um eine kurze Pause.");
  const url = new URL("https://www.wikidata.org/w/api.php");
  url.search = new URLSearchParams({format: "json", uselang: "de", ...params});
  let response;
  try {
    response = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: {"Api-User-Agent": "Filmbewertung/1.0 (private Edge extension)"},
      signal: AbortSignal.timeout(12000)
    });
    if (response.status === 429) {
      const seconds = Number(response.headers.get("Retry-After"));
      wikiRetryAt = Date.now() + Math.max(15, seconds || 60) * 1000;
      throw new Error();
    }
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.error) throw new Error();
    return data;
  } catch {
    if (Date.now() < wikiRetryAt) throw new Error("Wikidata bittet um eine kurze Pause.");
    throw new Error("Wikidata ist gerade nicht erreichbar.");
  }
}

async function candidates(title, byLabel = false) {
  let ids;
  if (byLabel) {
    const data = await wikidata({action: "wbsearchentities", language: "de", type: "item", search: title, limit: "10"});
    ids = (data.search || []).map(hit => hit.id);
  } else {
    const words = title.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const data = await wikidata({
      action: "query", list: "search", srnamespace: "0", srlimit: "12", srprop: "",
      srsearch: words + " haswbstatement:P345"
    });
    ids = (data.query?.search || []).map(hit => hit.title);
  }
  ids = ids.filter(id => /^Q\d+$/.test(id));
  if (!ids.length) return [];
  const data = await wikidata({
    action: "wbgetentities", ids: ids.join("|"), props: "labels|aliases|descriptions|claims|sitelinks", sitefilter: "dewiki|enwiki", languages: "de|en"
  });
  return Object.values(data.entities || {}).map(Filmtitel.movie).filter(Boolean);
}

async function identify(query) {
  const known = Filmtitel.knownTitle(query);
  if (known) return known;

  const key = JSON.stringify([query.title.toLowerCase(), query.year, query.literal.toLowerCase()]);
  const saved = matches.get(key);
  if (saved && Date.now() < saved.expires) return saved.result;
  if (running.has(key)) return running.get(key);
  const task = (async () => {
    let movies = await candidates(query.title);
    let result = Filmtitel.choose(query, movies);
    if (result.kind === "none") {
      movies = await candidates(query.title, true);
      result = Filmtitel.choose(query, movies);
    }
    if (result.kind === "none" && query.year) {
      const words = query.title.split(/\s+/);
      if (words.length >= 4) {
        // Kurze Suchanfragen finden Originaltitel. Geprüft wird immer der vollständige Linktitel.
        const pieces = new Set([words.slice(-3).join(" "), words.slice(0, 3).join(" ")]);
        const additional = [];
        for (const piece of pieces) additional.push(...await candidates(piece));
        result = Filmtitel.choose(query, additional);
      }
    }
    if (result.kind === "none" && query.literal) {
      movies = await candidates(query.literal);
      result = Filmtitel.choose({title: query.literal, year: null}, movies);
    }
    matches.set(key, {expires: Date.now() + day, result});
    if (matches.size > 250) matches.delete(matches.keys().next().value);
    return result;
  })();
  running.set(key, task);                                   // Gleichzeitige Suchen nach demselben Film bündeln.
  try {
    return await task;
  } finally {
    running.delete(key);
  }
}

async function ratingsSnapshot() {
  if (snapshot && Date.now() < snapshot.nextCheck) return snapshot;
  if (loading) return loading;
  loading = refreshSnapshot();
  try {
    snapshot = await loading;
    return snapshot;
  } finally {
    loading = null;
  }
}

async function refreshSnapshot() {
  const now = Date.now();
  const cache = await caches.open(cacheName).catch(() => null);
  let previous = snapshot;
  if (!previous && cache) {
    const cached = await cache.match(ratingsURL).catch(() => null);
    if (cached) {
      const savedAt = Number(cached.headers.get("x-saved-at"));
      const text = await cached.text();
      if (savedAt && isTable(text)) previous = {text, savedAt, nextCheck: savedAt + day};
    }
  }
  if (previous && now < previous.nextCheck) return previous;
  try {
    const response = await fetch(ratingsURL, {
      cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(28000)
    });
    if (!response.ok) throw new Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    let body = new Blob([bytes]).stream();
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      body = body.pipeThrough(new DecompressionStream("gzip"));   // HTTP kann die Datei bereits entpackt haben.
    }
    const text = await new Response(body).text();
    if (!isTable(text)) throw new Error();
    const stored = new Response(text, {headers: {"x-saved-at": String(now)}});
    if (cache) await cache.put(ratingsURL, stored).catch(() => {});
    return {text, savedAt: now, nextCheck: now + day};
  } catch {
    if (previous) return {...previous, nextCheck: now + 15 * 60000};
    throw new Error("IMDb-Bewertungsdatei konnte nicht geladen werden.");
  }
}

function isTable(text) {
  return /^tconst\taverageRating\tnumVotes\r?\n/.test(text) && /\ntt\d+\t\d/.test(text);
}

async function lookup(query) {
  const result = query.id
    ? {kind: "movie", item: {id: query.id, title: query.id, year: null}}
    : await identify(query);
  if (result.kind !== "movie") return result;
  const table = await ratingsSnapshot();
  const marker = "\n" + result.item.id + "\t";
  const index = table.text.indexOf(marker);                  // Exakte IMDb-ID am Zeilenanfang suchen.
  let score = null;
  if (index !== -1) {
    const begin = index + marker.length;
    const raw = table.text.slice(begin, table.text.indexOf("\t", begin));
    if (/^(?:10(?:\.0)?|[1-9](?:\.\d)?)$/.test(raw)) score = Number(raw);
  }
  return {...result, score, stale: Date.now() - table.savedAt >= day, savedAt: table.savedAt};
}
