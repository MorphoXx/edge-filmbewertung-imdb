"use strict";
importScripts("titel.js", "daten.js");

const queues = new Map();

function serial(tabId, work) {
  const previous = queues.get(tabId) || Promise.resolve();
  const next = previous.catch(() => {}).then(work);
  queues.set(tabId, next);
  return next.catch(() => {}).finally(() => {
    if (queues.get(tabId) === next) queues.delete(tabId);
  });
}

function originOf(url) {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.origin : null;
  } catch {
    return null;
  }
}

async function activeOrigin(tabId) {
  const key = "tab-" + tabId;
  return (await chrome.storage.session.get(key))[key] || null;
}

async function indicator(tabId, badge, title) {
  await chrome.action.setBadgeText({tabId, text: badge});
  await chrome.action.setBadgeBackgroundColor({tabId, color: badge === "!" ? "#a33417" : "#254f40"});
  await chrome.action.setTitle({tabId, title});
}

async function disable(tabId) {
  await chrome.storage.session.remove("tab-" + tabId);
  await chrome.tabs.sendMessage(tabId, {type: "stop"}, {frameId: 0}).catch(() => {});
  await indicator(tabId, "", "Filmbewertung in diesem Tab einschalten");
}

async function inject(tabId) {
  try {
    await chrome.scripting.executeScript({target: {tabId}, files: ["titel.js", "anzeige.js"]});
    await indicator(tabId, "AN", "Filmbewertung in diesem Tab ausschalten");
  } catch {
    await chrome.storage.session.remove("tab-" + tabId);
    await indicator(tabId, "!", "Diese Seite erlaubt keine Filmbewertung.");
  }
}

async function toggle(tab) {
  const tabId = tab.id;
  const origin = originOf(tab.url);
  if (origin && await activeOrigin(tabId) === origin) return disable(tabId);
  if (!origin) {
    await disable(tabId);
    return indicator(tabId, "!", "Auf einer normalen Webseite einschalten.");
  }
  await chrome.storage.session.set({["tab-" + tabId]: origin});
  await inject(tabId);
}

chrome.action.onClicked.addListener(tab => serial(tab.id, () => toggle(tab)));
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!change.url && change.status !== "complete") return;
  serial(tabId, async () => {
    const origin = await activeOrigin(tabId);
    if (!origin) return;
    if (origin !== originOf(change.url || tab.url)) return disable(tabId);
    if (change.status === "complete") await inject(tabId);   // Auf der nächsten Forenseite im selben Tab weiterarbeiten.
  });
});
chrome.tabs.onRemoved.addListener(tabId => serial(tabId, () => chrome.storage.session.remove("tab-" + tabId)));

async function respond(message, sender) {
  const origin = originOf(sender.url);
  if (!origin || sender.frameId !== 0 || !sender.tab || origin !== await activeOrigin(sender.tab.id)) {
    return {kind: "off"};
  }
  if (message.type === "active") return {kind: "on"};
  const id = typeof message.id === "string" && Filmtitel.imdbId.test(message.id) ? message.id : null;
  const query = id ? {id} : Filmtitel.parse(message.label);
  if (!query) return {kind: "skip"};
  return lookup(query);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "lookup" && message?.type !== "active") return;
  respond(message, sender).then(sendResponse, error => {
    sendResponse({kind: "error", text: error.message || "Suche fehlgeschlagen."});
  });
  return true;                                               // Antwortkanal bis zum Ende der Abfrage offen halten.
});
