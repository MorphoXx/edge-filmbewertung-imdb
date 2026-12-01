(() => {
  "use strict";
  if (globalThis.filmHinweisAktiv) return;
  globalThis.filmHinweisAktiv = true;

  const controller = new AbortController();
  const listeners = {capture: true, passive: true, signal: controller.signal};
  const host = document.createElement("div");
  host.dataset.filmbewertung = "";
  host.setAttribute("role", "status");
  const styles = {
    all: "initial", position: "fixed", inset: "auto", display: "block",
    "pointer-events": "none", "z-index": "2147483647", margin: "0",
    padding: "0", border: "0", transform: "none", width: "max-content",
    "max-width": "min(340px, calc(100vw - 16px))"
  };
  for (const [key, value] of Object.entries(styles)) host.style.setProperty(key, value, "important");
  const shadow = host.attachShadow({mode: "closed"});
  const style = document.createElement("style");
  style.textContent = [
    ".box{box-sizing:border-box;max-width:100%;padding:8px 11px;border:1px solid #4b5361;border-radius:8px;",
    "box-shadow:0 2px 10px #0005;background:#181c22;color:#f6f7f9;font:600 14px/1.35 system-ui,sans-serif;",
    "text-align:left;white-space:normal;overflow-wrap:anywhere;direction:ltr;color-scheme:dark}",
    ".box[data-rated] strong{color:#ffd76b}.detail{font-weight:400;color:#d5dae1;font-size:12px;",
    "white-space:pre-line}.detail:not(:empty){margin-top:2px}"
  ].join("");
  const box = document.createElement("div");
  box.className = "box";
  const headline = document.createElement("strong");
  const detail = document.createElement("div");
  detail.className = "detail";
  box.append(headline, detail);
  shadow.append(style, box);

  let current = null;
  let timer = null;
  let generation = 0;
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;

  function move() {
    frame = 0;
    if (!host.isConnected) return;
    const {width, height} = host.getBoundingClientRect();
    const margin = 8;
    const gap = 32;                                         // Freiraum zwischen Mauszeiger und Bewertung.
    const viewportWidth = document.documentElement.clientWidth || innerWidth;
    const maxX = Math.max(margin, viewportWidth - width - margin);
    const maxY = Math.max(margin, innerHeight - height - margin);
    const farX = pointerX < viewportWidth / 2 ? maxX : margin;
    let x = pointerX - width - gap;
    let y = pointerY - height - gap;
    if (x < margin) x = pointerX + gap;
    if (y < margin) {
      x = farX;                                             // Am oberen Rand diagonal nach unten ausweichen.
      y = maxY - Math.min(56, innerHeight / 8);             // Platz für die Linkadresse am Fensterrand lassen.
    } else if (innerHeight - pointerY < Math.min(144, innerHeight / 3)) {
      x = farX;                                             // Randnahe Linkhinweise können nach oben aufklappen.
      y = margin;
    }
    host.style.setProperty("left", Math.max(margin, Math.min(x, maxX)) + "px", "important");
    host.style.setProperty("top", Math.max(margin, Math.min(y, maxY)) + "px", "important");
  }

  function show(text, extra = "", rated = false) {
    headline.textContent = text;
    detail.textContent = extra;
    box.toggleAttribute("data-rated", rated);
    host.setAttribute("aria-label", [text, extra].filter(Boolean).join(" · "));
    if (!host.isConnected) document.documentElement.append(host);
    move();
  }

  function clear() {
    current = null;
    generation++;                                           // Verspätete Antworten früherer Links verwerfen.
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = 0;
    host.remove();
  }

  function stop() {
    clear();
    controller.abort();
    chrome.runtime.onMessage.removeListener(onMessage);
    delete globalThis.filmHinweisAktiv;
  }

  function onMessage(message) {
    if (message?.type === "stop") stop();
  }

  function describe(item) {
    return item.year ? item.title + " (" + item.year + ")" : item.title;
  }

  function display(result) {
    if (result.kind === "off") return stop();
    if (result.kind === "skip") return clear();
    if (result.kind === "error") return show(result.text);
    if (result.kind === "none") return show("Kein eindeutiger Filmtreffer");
    if (result.kind === "ambiguous") return show("Mehrere passende Filme", result.items.map(describe).join("\n"));
    let description = describe(result.item);
    if (result.stale) description += "\nLetzter Abruf: " + new Date(result.savedAt).toLocaleDateString("de-DE");
    if (result.score === null) return show("Keine IMDb-Bewertung", description);
    const score = result.score.toLocaleString("de-DE", {minimumFractionDigits: 1, maximumFractionDigits: 1});
    show("IMDb " + score + " / 10", description, true);
  }

  function getLink(event) {
    return event.composedPath().find(element => element instanceof HTMLAnchorElement && element.hasAttribute("href"));
  }

  function handle(event) {
    if (!event.isTrusted || event.pointerType === "touch") return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    const link = getLink(event);
    if (link && link === current) {
      if (host.isConnected && !frame) frame = requestAnimationFrame(move);
      return;
    }
    if (current) clear();
    if (!link || !/^https?:$/.test(link.protocol)) return;
    const direct = /^(?:www\.|m\.)?imdb\.com$/i.test(link.hostname)
      && /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?title\/(tt\d{7,12})(?:\/|$)/i.exec(link.pathname);
    if (!direct && link.closest("nav,[role=navigation],header,footer,[contenteditable=true]")) return;
    const label = (link.innerText || "").trim() || link.getAttribute("aria-label") || link.title || link.querySelector("img")?.alt || "";
    if (!direct && !Filmtitel.parse(label)) return;
    current = link;
    const token = ++generation;
    timer = setTimeout(async () => {
      if (!link.isConnected || token !== generation) return;
      show("Suchen …");
      try {
        const result = await chrome.runtime.sendMessage({type: "lookup", label: direct ? "" : label, id: direct ? direct[1] : null});
        if (token === generation && link.isConnected) display(result);
      } catch {
        if (token === generation) show("Erweiterung bitte erneut einschalten.");
      }
    }, 320);                                                // Beim Überqueren einer Linkliste nur den ruhenden Zeiger auswerten.
  }

  chrome.runtime.onMessage.addListener(onMessage);
  document.addEventListener("pointerover", handle, listeners);
  document.addEventListener("pointermove", handle, listeners);
  document.addEventListener("pointerout", event => {
    if (current && (!event.relatedTarget || !current.contains(event.relatedTarget))) clear();
  }, listeners);
  document.addEventListener("scroll", clear, listeners);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clear();
  }, listeners);
  window.addEventListener("blur", clear, listeners);
  window.addEventListener("resize", move, listeners);
  window.addEventListener("pagehide", clear, listeners);
  window.addEventListener("pageshow", async event => {
    if (event.persisted) {
      const result = await chrome.runtime.sendMessage({type: "active"}).catch(() => null);
      if (result?.kind !== "on") stop();
    }
  }, listeners);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") clear();
  }, listeners);
})();
