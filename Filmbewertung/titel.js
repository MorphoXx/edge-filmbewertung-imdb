(() => {
  "use strict";
  const imdbId = /^tt\d{7,12}$/;
  const tags = /\b(?:german(?:ized)?|deutsch|englisch|english|multi(?:sub|lang)?\d*|dubbed|uncut|remastered|remux|2160[pi]|1080[pi]|720[pi]|576[pi]|480[pi]|4k|uhd|blu[\s-]?ray|bd(?:rip|remux)|br[\s-]?rip|web[\s-]?(?:dl|rip|hd)|dvd[\s-]?rip|hd[\s-]?rip|hdtv|x26[45]|h[\s-]?26[45]|hevc|avc|av1|hdr(?:10\+?)?|dts(?:hd)?|ddp?\s*[257][ .]1|aac|ac3|atmos|mkv|mp4)\b/i;
  const releaseAfterYear = /^(?:DL|ML|DE|EN|US|SE|KV|E|IMAX|EXTENDED|UNRATED|REPACK|REGRADED|REREMASTERED|FINAL[\s-]+CUT|DIRECTOR['’]?S CUT)\b/i;
  const prefix = /^\s*(?:\[\s*(?:(?:film|movie|kino|hd|sd|uhd|4k|3d|dl|ml|german|deutsch|de|en|multi|1080p|2160p|720p|blu-ray|web-dl|unbestätigt)(?:[\s._/+|-]+|(?=\])))+\]\s*)+/i;
  const navigation = /^(?:anmelden|registrieren|antworten|suchen?|startseite|weiter|zurück|letzte seite|zum (?:ersten|letzten) beitrag|hier klicken|mehr (?:lesen|anzeigen)|download|downloads|login|impressum|datenschutz|profil|forum|themenoptionen|abonnieren|seite \d+|[#»«›‹…]+)$/i;
  const endTrim = /[\s()[\]{}|:;,/–—-]+$/u;

  function normalize(value) {
    return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
      .replace(/(\p{L})['’](?=\p{L})/gu, "$1").replace(/ß/g, "ss").replace(/&/g, " und ").replace(/[^\p{L}\d]+/gu, " ").trim();
  }

  function parse(raw) {
    if (typeof raw !== "string" || raw.length > 240) return null;
    let title = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
    if (!title || /^(?:[a-z]+:\/\/|www\.|mailto:)/i.test(title)) return null;
    title = title.replace(/^(?:(?:AW|RE):\s*)+/i, "").replace(prefix, "").replace(/[._]/g, " ");
    if (/\b(?:s\d{1,2}(?:e\d+)?|staffel\s*\d+)\b/i.test(title)) return null;
    title = title.replace(/\s+/g, " ").trim();
    if (/\b(?:collection|kollektion|boxset)\b.*\b(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}\b/i.test(title)) return null;
    let year = null;
    let literal = "";
    const years = [...title.matchAll(/(?:[\s[(|–—-]+)((?:18|19|20)\d{2})(?![\p{L}\d])/gu)];
    for (const match of years.reverse()) {
      const value = Number(match[1]);
      if (value < 1888 || value > new Date().getFullYear() + 2) continue;
      const after = title.slice(match.index + match[0].length).replace(/^[\s()[\]{}|:;,/–—-]+/u, "");
      if (after && after.search(tags) !== 0 && !releaseAfterYear.test(after)) continue;
      const base = title.slice(0, match.index).replace(/\s*\[(?:multi\d*|4k|uhd)\b[^\]]*\]\s*$/i, "").replace(endTrim, "");
      if (!base) continue;
      if (!/[[(]/.test(match[0])) literal = base + " " + match[1];
      title = base;
      year = value;
      break;
    }
    if (!year) {
      const cut = title.search(tags);                      // Sprachbezeichnungen vor einer Jahreszahl können zum Titel gehören.
      if (cut > 0) title = title.slice(0, cut);
    }
    title = title.replace(/\s+\|\s+.*$/, "").replace(/^[\s[({|]+/, "").replace(endTrim, "").trim();
    if (!title || title.length > 140 || navigation.test(title)) return null;
    if (!/[\p{L}]/u.test(title) && !/^\d{3,4}$/.test(title)) return null;
    return {title, year, literal};
  }

  // Belegte Forentitel, deren Schreibweise oder Produktionsjahr von den Suchdaten abweicht.
  // Nur vollständiger Titel und passendes Jahr dürfen eine IMDb-ID übernehmen.
  const titleAliases = [
    ["Terminator 3 Rebellion der Maschinen", 2003, "tt0181852", "Terminator 3 – Rebellion der Maschinen"],
    ["Das Ohr", 1970, "tt0066498", "Das Ohr"],
    ["Star Wars Episode II", 2002, "tt0121765", "Star Wars: Episode II – Angriff der Klonkrieger"],
    ["That's Why the Lady Is a Champ", 2025, "tt32323252", "That's Why the Lady Is a Champ"],
    ["Matrix 2 Reloaded", 2003, "tt0234215", "Matrix Reloaded"],
    ["Blade Runner", 1982, "tt0083658", "Blade Runner"],
    ["Oh La La 2", 2026, "tt36933402", "Oh la la 2"],
    ["Halb Tot", 2002, "tt0297162", "Halbtot – Half Past Dead"],
    ["Matrix 3 Revolutions", 2003, "tt0242653", "Matrix Revolutions"],
    ["Operation Fortune", 2023, "tt7985704", "Operation Fortune"],
    ["The Protector", 2025, "tt32277918", "The Protector – mit Graham Greene"],
    ["The Protector", 2025, "tt34748847", "The Protector – mit Shine Tom Chacko"]
  ];

  function knownTitle(query) {
    const wanted = normalize(query.title);
    const items = titleAliases.filter(([alias, year]) => year === query.year && normalize(alias) === wanted)
      .map(([, year, id, title]) => ({id, title, year}));
    if (items.length === 1) return {kind: "movie", item: items[0]};
    if (items.length > 1) return {kind: "ambiguous", items};
    return null;
  }

  function spellings(value) {
    const digraphs = value.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");
    return [normalize(value), normalize(digraphs)];
  }

  function values(entity, property) {
    return (entity.claims?.[property] || []).filter(c => c.rank !== "deprecated")
      .map(c => c.mainsnak?.datavalue?.value).filter(v => v != null);
  }

  function movie(entity) {
    const ids = values(entity, "P345").filter(id => typeof id === "string" && imdbId.test(id));
    if (ids.length !== 1) return null;
    const classes = values(entity, "P31").map(v => v.id);
    const descriptions = Object.values(entity.descriptions || {}).map(v => v.value).join(" ");
    const filmClass = classes.some(c => ["Q11424", "Q506240", "Q24869", "Q202866", "Q93204"].includes(c));
    if (classes.some(c => ["Q5398426", "Q21191270", "Q1983062", "Q7889"].includes(c))) return null;
    if (!filmClass && !/(?:film|movie|motion picture)/i.test(descriptions)) return null;
    if (!filmClass && /(?:television series|tv series|fernsehserie|episode of|folge der)/i.test(descriptions)) return null;
    const labels = Object.values(entity.labels || {}).map(v => v.value);
    const aliases = Object.values(entity.aliases || {}).flat().map(v => v.value);
    const original = values(entity, "P1476").map(v => v.text).filter(Boolean);
    const pages = ["dewiki", "enwiki"].map(site => entity.sitelinks?.[site]?.title)
      .filter(Boolean).map(name => name.replace(/\s*\((?:\d{4}(?: film)?|film)\)$/i, ""));
    const names = [...labels, ...aliases, ...original, ...pages];
    const years = values(entity, "P577").filter(v => v.precision >= 9)
      .map(v => Number(/^\+(\d{4})-/.exec(v.time)?.[1])).filter(Boolean);
    const title = entity.labels?.de?.value || entity.labels?.en?.value || names[0];
    if (!title) return null;
    return {id: ids[0], title, names, year: years.length ? Math.min(...years) : null};
  }

  function choose(query, movies) {
    const wanted = new Set(spellings(query.title));
    const found = new Map();
    for (const item of movies) {
      if (query.year && item.year !== query.year) continue; // Neuverfilmungen auseinanderhalten.
      const forms = new Set(item.names.flatMap(spellings));
      let matches = [...wanted].some(form => forms.has(form));
      if (!matches && query.year) {
        for (const form of wanted) {
          const words = form.split(" ");
          matches = words.some((_, split) => split > 0 &&
            forms.has(words.slice(0, split).join(" ")) && forms.has(words.slice(split).join(" ")));
          if (matches) break;
        }
      }
      if (matches) found.set(item.id, {id: item.id, title: item.title, year: item.year});
    }
    const items = [...found.values()];
    if (items.length === 1) return {kind: "movie", item: items[0]};
    if (items.length > 1) return {kind: "ambiguous", items: items.slice(0, 3)};
    return {kind: "none"};
  }

  globalThis.Filmtitel = {parse, movie, choose, knownTitle, imdbId};
})();
