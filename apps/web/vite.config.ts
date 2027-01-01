import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, type Plugin, type Rolldown } from "vite";

import { awakeWorker } from "../../scripts/build/awakeWorker.mjs";
import { clientChunks as lucideChunks } from "../../scripts/build/chunks.mjs";
import { leaveOut } from "../../scripts/build/leftOut.mjs";
import { TEXT_CHUNK, textImportersOf } from "../../scripts/build/manifest.mjs";

// Server-side env for dev and builds: apps/web/.env (auth), then
// packages/data/.env (DATABASE_URL), so there's one copy of each value. Real
// env vars win, and missing files are fine (Vercel sets real env vars).
// Not under Vitest: the web:components project extends this config in the same
// process as the integration project, and the dev DATABASE_URL loaded here
// would win over packages/data/.env.test(.local).
if (!process.env.VITEST) {
  for (const file of [".env", "../../packages/data/.env"]) {
    try {
      process.loadEnvFile(new URL(file, import.meta.url));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
}

// The bundle budget (scripts/build/) needs to know which source modules each
// client chunk holds, which Vite's manifest doesn't list: write them beside it,
// and who imports each English namespace, so a violation can say.
const chunkModules = (): Plugin => ({
  name: "caretook:chunk-modules",
  apply: "build",
  applyToEnvironment: (environment) => environment.name === "client",
  generateBundle(_options, bundle) {
    const chunks: Record<string, string[]> = {};
    for (const [file, item] of Object.entries(bundle)) {
      if (item.type === "chunk") chunks[file] = Object.keys(item.modules);
    }
    this.emitFile({ type: "asset", fileName: ".vite/chunk-modules.json", source: JSON.stringify(chunks) });
    const importers = textImportersOf(Object.values(chunks).flat(), (id) => this.getModuleInfo(id));
    this.emitFile({
      type: "asset",
      fileName: ".vite/text-importers.json",
      source: JSON.stringify(importers),
    });
  },
});

// The server names a language's text chunks in its response (.server/textPreload.ts),
// and their hashed names exist only once the client is built. React Router
// builds the client first: it records them, by chunk name, beside Vite's
// manifest, and the server build reads that in place of .server/textChunks.ts's
// empty list. At build, not when serving: a Vercel function has no client files.
const TEXT_CHUNKS_FILE = ".vite/text-chunks.json";
const textChunks = (): Plugin => ({
  name: "caretook:text-chunks",
  apply: "build",
  generateBundle(_options, bundle) {
    if (this.environment.name !== "client") return;
    const found: Record<string, string[]> = {};
    for (const item of Object.values(bundle)) {
      if (item.type === "chunk" && TEXT_CHUNK.test(basename(item.fileName)))
        (found[item.name] ??= []).push(`/${item.fileName}`);
    }
    this.emitFile({ type: "asset", fileName: TEXT_CHUNKS_FILE, source: JSON.stringify(found) });
  },
  load: {
    filter: { id: /[\\/]app[\\/]\.server[\\/]textChunks\.ts$/ },
    handler() {
      if (this.environment.name === "client") return null;
      const { root, environments } = this.environment.getTopLevelConfig();
      const client = environments.client;
      if (!client) throw new Error("no client build to read the text chunks of");
      const file = resolve(root, client.build.outDir, TEXT_CHUNKS_FILE);
      // Missing, the build fails: the client build always writes it first.
      return `export const TEXT_CHUNKS = ${readFileSync(file, "utf8")};`;
    },
  },
});

// A build prerenders its pages through a preview server, which loads the server build only when the
// first page is asked for, inside the 10 s React Router gives each page (it has no setting for it). On a
// busy machine the load alone took longer and failed the build. Loaded here, before the server starts,
// it has the time it needs, and the first page finds it loaded.
const loadBeforePrerender = (): Plugin => ({
  name: "caretook:load-before-prerender",
  async configurePreviewServer({ config }) {
    // React Router sets it only while a build prerenders.
    if (process.env.IS_RR_BUILD_REQUEST !== "yes") return;
    // One server build, or, by Vercel's preset, a bundle for each kind of function: React Router gives
    // each an environment of its own, and loads them all for the first page.
    const entries = Object.entries(config.environments)
      .filter(([name]) => name === "ssr" || name.startsWith("ssrBundle_"))
      .map(([, { build }]) => resolve(config.root, build.outDir, "index.js"))
      .filter((entry) => existsSync(entry));
    // Not Vite's logger: React Router silences this server's.
    if (!entries.length) console.warn("no server build to load before prerendering");
    for (const entry of entries) await import(pathToFileURL(entry).href);
  },
});

// Native has no marketing pages, so an unused marketing import (AuthCard's
// header, dropped there) must take the site's links and words with it: no
// marketing module does anything on load, and Rolldown can't tell by itself.
const dropMarketing = (): Plugin => ({
  name: "caretook:drop-marketing",
  apply: () => process.env.BUILD_TARGET === "native",
  transform: {
    filter: { id: /[\\/]routes[\\/]marketing[\\/]/ },
    handler: () => ({ moduleSideEffects: false }),
  },
});

// The demo build (APP_ENV=demo) shows the demo's start page on / in the home page's place.
// `import.meta.env.DEMO_BUILD` says which as a literal, read from `APP_ENV` as `import.meta.env` reads
// it and trimmed as isDemoBuild trims it (lib/marketing/noindex.ts): the bundler drops a branch on a
// literal before it splits chunks, which it doesn't for a call or a string method. Every other build's
// home route then keeps only an unused import of the start page, which must not load it, the account
// card and the API client with the home page: the page does nothing on load, and Rolldown can't tell.
const demoStart = (): Plugin => ({
  name: "caretook:demo-start",
  config: (config, { mode }) => {
    const appEnv = loadEnv(mode, config.envDir || config.root || process.cwd(), "APP_ENV").APP_ENV;
    return { define: { "import.meta.env.DEMO_BUILD": JSON.stringify(appEnv?.trim() === "demo") } };
  },
  transform: {
    filter: { id: /[\\/]routes[\\/]marketing[\\/]home[\\/]DemoStart\.tsx$/ },
    handler: () => ({ moduleSideEffects: false }),
  },
});

// Client chunk groups (B-960, B-966, B-965): React, lucide-react's own code, the
// icons only the app reaches in two (`icons` for the first /app load,
// `icons-pages` for the rest; the public pages never load them), the public pages' icons by page, and the first /app load's small
// helpers in two chunks. The plugins read which icons each module imports and
// set the entry signatures the helper groups need. The rules and why: scripts/build/chunks.mjs; `pnpm build:budget`
// checks the shape.
const clientChunks = lucideChunks<Plugin, Rolldown.CodeSplittingOptions>();

export default defineConfig({
  // VITE_* as usual, plus APP_ENV (staging | production): it's public, and
  // prerendered pages and every page's noindex read it at build (lib/marketing/noindex.ts).
  envPrefix: ["VITE_", "APP_ENV"],
  // The build target (web | native), for client code: only web builds register the service worker.
  // (build-target.ts's rule, read here directly: Vite's native config loader can't import it.)
  define: {
    "import.meta.env.BUILD_TARGET": JSON.stringify(process.env.BUILD_TARGET === "native" ? "native" : "web"),
    // The commit this is built from (Vercel's, then GitHub's). Read only in entry.server.tsx, which
    // puts it in the page: in client code it would rename the hashed files on every commit.
    "import.meta.env.APP_VERSION": JSON.stringify(
      (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || "dev").slice(0, 7),
    ),
    // The support link the build saw, as react-router.config.ts prerenders Support by it: the sitemap,
    // served at runtime on Vercel where SUPPORT_PAYMENT_LINK is unset, lists Support by it too.
    "import.meta.env.BUILD_SUPPORT_LINK": JSON.stringify(process.env.SUPPORT_PAYMENT_LINK ?? ""),
  },
  // Component tests (Vitest's `web:components` project) load this config for
  // `~/`, Tailwind, daisyUI and the dedupes, but render routes in React
  // Router's test stub: the framework plugin isn't for tests.
  plugins: [
    tailwindcss(),
    !process.env.VITEST && reactRouter(),
    chunkModules(),
    textChunks(),
    loadBeforePrerender(),
    dropMarketing(),
    demoStart(),
    leaveOut<Plugin>(),
    ...clientChunks.plugins,
  ],
  // The bundle budget reads .vite/manifest.json from the web client build.
  build: { manifest: true },
  // Both targets' client builds (the server build keeps its default split).
  environments: {
    client: { build: { rolldownOptions: { output: { codeSplitting: clientChunks.codeSplitting } } } },
  },
  // One copy each of yjs (Yjs breaks with two: its `instanceof` checks fail),
  // React, and ProseMirror's packages.
  resolve: {
    tsconfigPaths: true,
    dedupe: ["yjs", "react", "react-dom", "prosemirror-model", "prosemirror-state", "prosemirror-view"],
  },
  // IPv4 loopback, not "localhost" (which Node binds to [::1] only): the
  // PowerSync container fetches Better Auth's JWKS through
  // host.docker.internal, which Docker Desktop forwards to 127.0.0.1 (and
  // Vite refuses unknown Host headers).
  // WEB_PORT (a loop's apps/web/.env) pins the port; a CLI --port still wins.
  server: {
    host: "127.0.0.1",
    allowedHosts: ["host.docker.internal"],
    // The app answers CORS itself (/rpc, /api/auth: the native app's origins, with
    // credentials). Vite's own would answer every preflight first, allowing only
    // http(s) localhost, so the native app couldn't call a dev server.
    cors: false,
    ...(process.env.WEB_PORT && { port: Number(process.env.WEB_PORT), strictPort: true }),
  },
  // PowerSync runs SQLite (WASM) in web workers. Pre-bundling breaks the
  // worker and WASM URLs, and the workers are ES modules.
  //
  // The editor's packages are pre-bundled up front, in one pass, so yjs is
  // shared rather than copied into each bundle, and opening live notes for
  // the first time doesn't re-optimize (which reloads the page mid-session).
  // The same goes for the packages the startup scan misses, reached only
  // later or behind a dynamic import: a late one reloads every open tab,
  // which drops the sync stream and can mix old and new chunks. They are the
  // sync's Drizzle driver, the date fields' date library, the repeat rules'
  // rrule (a dependency of @caretook/data, hence the `>` path) and the
  // two-factor setup's QR codes. Check with: a late find logs
  // "dependency optimized: <name>" after the server starts.
  optimizeDeps: {
    exclude: ["@powersync/web"],
    include: [
      "yjs",
      "@tiptap/react",
      "@tiptap/starter-kit",
      "@tiptap/extension-collaboration",
      "@tiptap/y-tiptap",
      "@tiptap/extension-mention",
      "@tiptap/suggestion",
      "@powersync/drizzle-driver",
      "@internationalized/date",
      "@caretook/data > rrule",
      "qrcode",
    ],
  },
  // A second dev server on this checkout (the phone server, risa.json's
  // services.web-phone) sets its own VITE_CACHE_DIR, so the two don't rewrite
  // each other's pre-bundled packages; unset, Vite's default.
  ...(process.env.VITE_CACHE_DIR && { cacheDir: process.env.VITE_CACHE_DIR }),
  // `awakeWorker`: PowerSync's answers at once in WebKit (a build's only).
  worker: { format: "es", plugins: () => [awakeWorker<Plugin>()] },
});
