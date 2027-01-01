// The web build's initial chunks, for the bundle budget (budget.mjs).
//
// Reads a web build's client directory (the budget's is
// apps/web/build/budget/client): React Router's route manifest
// (assets/manifest-*.js: each route's module and static imports), and
// .vite/chunk-modules.json (the source modules of each chunk, written by
// vite.config.ts's chunkModules, beside Vite's own manifest.json) and
// .vite/text-importers.json (who imports each English namespace, by it too).
//
// Groups: `entry` (the client entry), `root` (entry + the root route) and `app`
// (root + the /app layout and its ancestors): what a first visit to /app loads.
// `group` adds the group layout, which `app` doesn't hold (B-3825); Jot's box and the scan's code load after it (B-4083).
// `app-home` adds /app's own page, the list of groups, which neither holds (B-5524).
// Then the public pages (B-966): `home` (/) and `sign-in`, each with its
// ancestors, and `public`: what any public page loads (every route
// chunks.mjs's routeKind doesn't count as the app's, with its ancestors).

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { namespaceOf } from "./budget.mjs";
import { routeKind } from "./chunks.mjs";

/** The route manifest's `window.__reactRouterManifest = {…}` assignment, evaluated. */
export function parseRouteManifest(source) {
  const window = {};
  new Function("window", source)(window);
  return window.__reactRouterManifest;
}

/**
 * Who imports each English namespace, from the module graph: { <namespace's id>: [id, …] }.
 * A barrel (an index that re-exports it) stands for its own importers that name the namespace.
 */
export function textImportersOf(ids, getModuleInfo) {
  const found = {};
  for (const id of ids) {
    const namespace = namespaceOf(id);
    if (namespace === null) continue;
    const named = new RegExp(`(import|export)\\s*\\{[^}]*\\b${namespace.replace(/^.*\//, "")}\\b`);
    const users = new Set();
    const seen = new Set([id]);
    const queue = [id];
    while (queue.length) {
      const from = queue.shift();
      for (const importer of getModuleInfo(from)?.importers ?? []) {
        if (seen.has(importer)) continue;
        seen.add(importer);
        // Past a barrel the graph alone can't tell which names a module takes: its code does.
        if (/[\\/]index\.ts$/.test(importer)) queue.push(importer);
        else if (from === id || named.test(getModuleInfo(importer)?.code ?? "")) users.add(importer);
      }
    }
    found[id] = [...users].sort();
  }
  return found;
}

/** The id of /app's own page. */
const APP_HOME = "routes/app/home/route";

const file = (url) => url.replace(/^\//, "");

/** A route's own chunk and its static imports. */
function routeChunks(route) {
  return [route.module, ...route.imports].map(file);
}

const unique = (list) => [...new Set(list)];

/**
 * The listing from the parsed pieces; `gzipOf(chunk)` gives a chunk's gzip size.
 * `appRoute` is the id of the /app layout, `styles` each stylesheet's text.
 */
export function buildListing({ routeManifest, chunkModules, textImporters = {}, styles = {}, gzipOf, appRoute = "app" }) {
  const { routes } = routeManifest;
  const entry = routeManifest.entry;
  const entryChunks = [entry.module, ...entry.imports].map(file);
  const chain = (id) => {
    const list = [];
    for (let r = routes[id]; r; r = routes[r.parentId]) list.push(r);
    return list;
  };
  // What a first visit to the route loads: the entry, then the route and its ancestors.
  const load = (id) => unique([...entryChunks, ...chain(id).reverse().flatMap(routeChunks)]);
  // A layout with an id of its own (`app`, `admin`) isn't a route file: its children tell.
  const isApp = (id) => chain(id).some((r) => r.id === appRoute || r.id === "admin" || routeKind(r.id) === "app");
  const publicRoutes = Object.keys(routes).filter((id) => !isApp(id));

  // A moved page would leave its group empty but for the entry, and its rules would pass unseen.
  if (!routes[APP_HOME]) throw new Error(`no route ${APP_HOME} in the route manifest: update APP_HOME`);

  const groups = {
    entry: entryChunks,
    root: load("root"),
    app: load(appRoute),
    // What every page of a care group loads: the /app layout, then the group's.
    group: load("group"),
    "app-home": load(APP_HOME),
    home: routes["routes/marketing/home/route"] ? load("routes/marketing/home/route") : [],
    "sign-in": routes["routes/sign-in"] ? load("routes/sign-in") : [],
    public: unique(publicRoutes.flatMap(load)),
    // The first load of every page: what a visit to any route loads.
    pages: unique(Object.keys(routes).flatMap(load)),
  };
  const chunks = {};
  for (const chunk of unique(Object.values(groups).flat())) {
    // A chunk with no module list could hide a forbidden module: refuse it.
    if (!(chunk in chunkModules)) throw new Error(`${chunk} has no module list in .vite/chunk-modules.json`);
    chunks[chunk] = { gzip: gzipOf(chunk), modules: chunkModules[chunk] };
  }
  return { groups, chunks, modules: chunkModules, textImporters, styles };
}

/**
 * A chunk's gzip bytes, with the hashes in the file names it mentions left out: they change with any
 * edit anywhere in the app, and compress to a few bytes more or less each time (B-3336). So a size is a
 * little under what is served, and moves only when the code does.
 */
export const stableGzip = (source) => gzipSync(source.replace(/-[\w-]{8}(?=\.(?:js|css|svg|png|woff2|wasm)\b)/g, "")).length;

/** Reads the listing from a build's client directory. */
export function readListing(clientDir) {
  const manifestFile = readdirSync(join(clientDir, "assets")).find((f) => /^manifest-.*\.js$/.test(f));
  if (!manifestFile) throw new Error(`no route manifest in ${clientDir}/assets: build the web target first`);
  const read = (p) => readFileSync(join(clientDir, p), "utf8");
  const sheets = readdirSync(join(clientDir, "assets")).filter((f) => f.endsWith(".css"));
  return buildListing({
    routeManifest: parseRouteManifest(read(`assets/${manifestFile}`)),
    chunkModules: JSON.parse(read(".vite/chunk-modules.json")),
    textImporters: JSON.parse(read(".vite/text-importers.json")),
    styles: Object.fromEntries(sheets.map((f) => [`assets/${f}`, read(`assets/${f}`)])),
    gzipOf: (chunk) => stableGzip(read(chunk)),
  });
}

/**
 * The SQLite build the local database loads at every start: PowerSync's
 * default VFS (IDBBatchAtomicVFS) runs the async build, unencrypted (`mc-` is
 * the encrypted one). Without it offline the database can't open, so the app
 * can't show anything (B-777).
 */
export const SQLITE_WASM = /^wa-sqlite-async-[\w-]+\.wasm$/;

/** The offline page, copied from apps/web/public/ (OFFLINE_PATH in serviceWorkerRoutes.ts). */
export const OFFLINE_PAGE = "/offline.html";

/** A translation's chunk, named after its module (packages/data/src/i18n/es/text-es-*.ts). */
export const TEXT_CHUNK = /^text-[a-z]{2,3}-[^/]*\.js$/;

/**
 * The PDF reader with its package (the apps ship it; the website fetches it), a chunk named after its module (apps/web/app/lib/scan/webPdf.ts):
 * most of a megabyte that few people ever ask for, so it is out of the precache list, and the worker keeps it on
 * first use. Its own worker is an `.mjs`, which the list never took.
 */
export const PDF_CHUNK = /^webPdf-[^/]*\.js$/;

/**
 * The worker that sorts a paper of over 20 pages (apps/web/app/lib/paperwork/paperSort.worker.ts), 0.7 MB: out of the
 * precache list for the same reason, and kept on first use.
 */
export const PAPER_SORT_CHUNK = /^paperSort\.worker-[^/]*\.js$/;

/** The horizon's drawing, light and dark in one file (apps/web/app/components/brand/blue-ridge.svg, B-3271, B-3431). */
export const HORIZON = /^blue-ridge-[^/]*\.svg$/;

/** The translations' chunks: out of the precache list, kept by the worker for the languages a device uses. */
export const textList = ({ files }) =>
  [...new Set(files.filter((f) => TEXT_CHUNK.test(f)))].sort().map((f) => `/assets/${f}`);

/**
 * The service worker's precache list (scripts/build/service-worker.mjs): the
 * shell first, the offline page (public/offline.html, B-788: what a failed
 * page load outside /app gets), then every JS, CSS and font (woff2) file the build wrote to
 * `assets/` (`files`, their names), the horizon (`HORIZON`: the start-up
 * screen's, offline too), and the SQLite WASM the device loads
 * (`SQLITE_WASM`, 2.2 MB). The fonts (app/fonts/, B-415) are in so the
 * offline shell keeps its typeface, and their hashes version the worker.
 *
 * The directory, not Vite's client manifest (B-777): PowerSync's database
 * worker is its own bundle, whose chunks (the VFS it opens, the SQLite glue)
 * the manifest doesn't list, and it fetches them and the WASM through the
 * service worker at every start. Left out, offline they could come only from
 * the HTTP cache, which phones evict, and then the database can't open. The
 * other three SQLite builds (5 MB) stay out; the worker keeps any other
 * `/assets/` file on first use (`keep` in serviceWorkerRoutes.ts).
 */
export function precacheList({ files, shell = "/app", offline = OFFLINE_PAGE }) {
  const left = [TEXT_CHUNK, PDF_CHUNK, PAPER_SORT_CHUNK];
  const precached = (f) =>
    (/\.(js|css|woff2)$/.test(f) && !left.some((chunk) => chunk.test(f))) || HORIZON.test(f) || SQLITE_WASM.test(f);
  const assets = files.filter(precached).map((f) => `/assets/${f}`);
  return [shell, offline, ...[...new Set(assets)].sort()];
}

/** The precache list of a build's client directory. */
export function readPrecacheList(clientDir) {
  const files = readdirSync(join(clientDir, "assets"));
  if (!files.some((f) => /^manifest-.*\.js$/.test(f)))
    throw new Error(`no route manifest in ${clientDir}/assets: build the web target first`);
  // A renamed SQLite build would quietly bring the blank offline start back.
  if (!files.some((f) => SQLITE_WASM.test(f)))
    throw new Error(`no SQLite WASM matching ${SQLITE_WASM} in ${clientDir}/assets: update SQLITE_WASM`);
  // Without it the install's precache would fail on every device.
  if (!existsSync(join(clientDir, OFFLINE_PAGE))) throw new Error(`no ${OFFLINE_PAGE} in ${clientDir}`);
  return { list: precacheList({ files }), text: textList({ files }) };
}
