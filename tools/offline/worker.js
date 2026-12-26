// The service worker. offline.ts puts `const SITE = { version, files, large };` above this text and
// writes both to offline.js, next to index.html.
//
// A page and the files it names always come from the same build: a new build is stored in a cache of
// its own and takes over only when no tab uses the old one, so it never calls skipWaiting().

const SITE_CACHES = "cubemetrics-site-";
const NOW = SITE_CACHES + SITE.version;
const MODELS = "cubemetrics-models";
const PATIENCE_MS = 4_000;
const FROM_FOLDER = "x-setup-folder";

const base = new URL("./", self.location.href);
const at = (path) => new URL(path, base).href;

self.addEventListener("install", (event) => event.waitUntil(keepSite()));
self.addEventListener("activate", (event) => event.waitUntil(takeOver()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(base.href) || request.headers.has("range")) return;
  const path = url.pathname.slice(base.pathname.length);
  if (path === "" || path === "index.html") {
    if (request.mode === "navigate") event.respondWith(page(request));
  } else if (path.startsWith("assets/")) event.respondWith(asset(request));
  else if (path.startsWith("models/")) event.respondWith(model(event));
  else if (SITE.files.includes(path)) event.respondWith(newest(request));
});

async function keepSite() {
  const cache = await caches.open(NOW);
  const keep = async (path) => {
    // Names under assets/ change with their content, so a copy from an older build is the same file.
    const had = path.startsWith("assets/") ? await caches.match(at(path)) : undefined;
    const response = had ?? (await fetch(at(path), { cache: "no-cache" }));
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    if (path === "index.html") await checkPage(response.clone());
    await cache.put(at(path), response);
  };
  await Promise.all(SITE.files.map(keep));
  for (const path of SITE.large) {
    const had = await caches.match(at(path));
    if (had) await cache.put(at(path), had);
  }
}

// While a new version spreads, the host can still serve the last index.html. Kept with this build's
// files it would name files that are not here. Failing makes the browser try again on the next visit.
async function checkPage(response) {
  const named = (await response.text()).match(/assets\/[\w.-]+/g) ?? [];
  const missing = named.find((path) => !SITE.files.includes(path) && !SITE.large.includes(path));
  if (missing) throw new Error(`index.html is from another build: ${missing}`);
}

async function takeOver() {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(SITE_CACHES) && n !== NOW).map((n) => caches.delete(n)));
  await self.clients.claim();
}

const kept = async (path) => (await caches.open(NOW)).match(at(path));

async function page(request) {
  const mine = await kept("index.html");
  if (!mine) return fetch(request);
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, null));
  const answer = await Promise.race([fetch(request).catch(() => null), late]);
  return answer && answer.status < 500 ? answer : mine;
}

async function asset(request) {
  const cache = await caches.open(NOW);
  const mine = await cache.match(request.url);
  if (mine) return mine;
  const response = await fetch(request);
  if (response.ok && !isPage(response)) await cache.put(request.url, response.clone()).catch(() => {});
  return response;
}

async function newest(request) {
  const response = await fetch(request).catch(() => null);
  if (response?.ok) return response;
  const path = new URL(request.url).pathname.slice(base.pathname.length);
  return (await kept(path)) ?? response ?? Response.error();
}

const isPage = (response) => response.headers.get("content-type")?.includes("text/html") ?? false;
const stamp = (response) => response.headers.get("etag") ?? response.headers.get("last-modified");

async function model(event) {
  const { url } = event.request;
  const cache = await caches.open(MODELS);
  const mine = await cache.match(url);
  const fresh = await fetch(url, { cache: "no-cache" }).catch(() => null);
  if (!fresh?.ok) return mine ?? fresh ?? Response.error();
  if (mine && stamp(mine) !== null && stamp(mine) === stamp(fresh)) {
    await fresh.body?.cancel();
    return mine;
  }
  if (!isPage(fresh) && !fresh.headers.has(FROM_FOLDER)) event.waitUntil(cache.put(url, fresh.clone()).catch(() => {}));
  return fresh;
}
