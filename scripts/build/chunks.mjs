// The client build's chunk groups (apps/web/vite.config.ts), pure so they're unit-tested.
//
// B-960: the icons only the app reaches share two chunks, not one per icon:
// `icons` (what the first /app load reaches: the frame, its lazy parts, the
// group layout, the timeline or /app's home), so that load fetches one file
// for them, and `icons-pages` (the rest: the settings', the editor's, …), which
// comes with the pages that show them and stays off every /app page (B-1957). React has its own
// group, ahead of the icons, or the icons group would take React with it (a
// group takes its modules' dependencies) and drag every icon into the entry.
//
// B-966: the public pages (marketing, sign-in, the signed-out account pages)
// never fetch `icons`. An icon a public page reaches goes in `icons-public`
// with lucide-react's own code (createLucideIcon, Icon, …, which every icon
// imports), or in `icons-marketing` when only marketing pages reach it, so
// sign-in doesn't fetch the marketing sections' icons. The /app load fetches
// all but `icons-pages`; a public page one or two. Invite and join count as the app: they
// render the app's own components (the repeat editor, visit prep) and lead
// into /app, so their icons stay in the app's two rather than in sign-in's chunk.
// Route chunks are left to the automatic split, so routes stay lazy.
// `pnpm build:budget` checks the shape (budget.json's `together` and `keepOut`).
//
// B-965: the app's small helpers (lib/, components/, packages/*/src) that the
// first /app load reaches share three chunks: `app-helpers` (what the /app
// layout reaches, loaded on every /app page), `group-helpers` (what the group
// layout does besides: Jot's window, off /app's home and the account's
// settings, B-3825) and `landing-helpers` (what only the timeline or /app's
// home reaches), so that load fetches three files for them, not one each. A group normally takes its modules' dependencies
// with it, which would drag rrule and yjs into the /app shell, so these groups
// don't (`includeDependenciesRecursively: false`, which needs entry signatures
// `allow-extension` rather than React Router's `exports-only`: the plugin
// sets it, and route modules keep their exports). Without `strictExecutionOrder`
// (it wraps every module: ~45 KB gz more on that load) a helper joins only
// when everything it imports is a member too or loaded first, by the entry or
// the root route: then no chunk cycle runs a module before its imports. A
// helper a public page reaches stays out, so those pages never fetch them.
//
// What every page loads first has one too, `entry-helpers`: our own small modules the client entry reaches, not a
// file each. One joins only when all it imports, however far down, is such a module or React, so the chunk can't be
// in a cycle (B-3336). Not the root route's: it reaches whole barrels (the UI kit's), most of which it doesn't use.
//
// What the root route alone brings to every page is in `root-helpers`: its own small modules, by name
// (`ROOT_HELPERS`), and its parts of React Router and react-i18next (`ROOT_LIBS`). React Router's core, which the
// entry loads, is in `router`. In a file each, gzip began again in every one, 4 KB over the lot (B-5464).
//
// Each area's label maps (packages/data/src/i18n/en/labels/<area>.ts) are leaf
// modules read by screens and by the lazy Spanish chunk, whose dependencies the
// entry lists: alone they'd be a chunk each, so they share two, `labels` (what
// the /app layout reads) and `labels-pages` (the rest). Having no imports,
// one can't be in a chunk cycle, so a helper may import it.
//
// Two kinds never join a helper group, whatever the graph says: the English
// text (packages/data/src/i18n/) and `RichText.tsx`, `useWords.ts`, `entryDisplay.ts` and
// `specialties.ts` (the provider form's suggestions, read from `providers`), which bring text with them. `app-helpers` is in the app group, so a namespace there
// would load on every /app page rather than with the routes that use it.
// `pnpm build:budget` checks what they hold (budget.json's `textIn`).
//
// Which icons a module uses: `import { Pill } from "lucide-react"` resolves to
// lucide's barrel, which imports every icon, so the module graph alone can't
// tell. The plugin reads each module's named imports and the barrel's exports
// (name → icon file) as they're transformed.

const LUCIDE = /node_modules[\\/]lucide-react[\\/]/;
const LUCIDE_ICON = /node_modules[\\/]lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/](?!index\.)([\w-]+)\.mjs$/;
const LUCIDE_BARREL = /node_modules[\\/]lucide-react[\\/]dist[\\/]esm[\\/]lucide-react\.mjs$/;

/** The kind of page a route file (or React Router route id) is: "app", "marketing" or "public". */
export function routeKind(path) {
  if (/(^|[\\/])routes[\\/]((app|admin|dev)[\\/]|account[\\/](invite|join)[\\/])/.test(path)) return "app";
  if (/(^|[\\/])routes[\\/]marketing[\\/]/.test(path)) return "marketing";
  return "public";
}

/** Our own code: the web app's and the packages' sources. */
const OURS = /[\\/](apps[\\/]web[\\/]app|packages[\\/][\w-]+[\\/]src)[\\/]/;
/** A route's own module (`route.tsx`) or a build id with a query (React Router's route chunks, virtual modules). */
const ROUTE_OR_QUERY = /[\\/]routes[\\/](.*[\\/])?route\.tsx|\?/;
/** Text, and what brings it along: never in a helper group (the labels have their own, below). */
const TEXT =
  /[\\/](packages[\\/]data[\\/]src[\\/]i18n[\\/]|apps[\\/]web[\\/]app[\\/]lib[\\/](i18n[\\/](RichText\.tsx|useWords\.ts)|timeline[\\/]entryDisplay\.ts|providers[\\/]specialties\.ts)(\?|$))/;
/**
 * The translator with its React provider, the app's text and the common words, which the entry always loads: one chunk,
 * `i18n`, however the rest of the app splits (B-5358).
 */
const I18N =
  /node_modules[\\/]i18next[\\/]|node_modules[\\/]react-i18next[\\/]dist[\\/]es[\\/](I18nextProvider|context)\.js$|[\\/]packages[\\/]data[\\/]src[\\/]i18n[\\/](create|namespace|en[\\/]common)\.ts$|[\\/]apps[\\/]web[\\/]app[\\/]lib[\\/]i18n[\\/]text\.ts$/;
/** React's own group. */
const REACT = /node_modules[\\/](react|react-dom|scheduler)[\\/]/;
/** React Router's core: the client entry loads it. */
const ROUTER = /node_modules[\\/]react-router[\\/](?!.*[\\/]lib[\\/]dom[\\/](dom|lib)\.js$)/;
/**
 * What the root route loads of the libraries and the entry doesn't: React Router's links, forms and scrolling, and
 * react-i18next's hook. Not its `Trans`, which comes with `RichText`.
 */
const ROOT_LIBS =
  /node_modules[\\/]react-router[\\/].*[\\/]lib[\\/]dom[\\/](dom|lib)\.js$|node_modules[\\/]react-i18next[\\/]dist[\\/]es[\\/](useTranslation|utils|unescape|defaults|i18nInstance)\.js$/;
/**
 * What root.tsx itself loads, each module named: its barrels (the UI kit's, the brand's) reach far more than it uses,
 * and the module graph can't tell. What these import is here too, or loads with the entry. A module left off is a file
 * of its own, which only costs bytes; one that moved fails chunks.test.mjs.
 */
export const ROOT_HELPERS = [
  "apps/web/app/components/brand/AppLoading.tsx",
  // Empty but in the demo build; out of the group, its chunk and this one would import each other.
  "apps/web/app/components/brand/DemoRibbon.tsx",
  "apps/web/app/components/brand/LoadingMark.tsx",
  "apps/web/app/components/brand/LogoMark.tsx",
  "apps/web/app/components/support/SupportHelp.tsx",
  "apps/web/app/components/support/index.ts",
  "apps/web/app/components/ui/AppKit.tsx",
  "apps/web/app/lib/app-shell/appVersion.ts",
  "apps/web/app/lib/app-shell/supportEmail.ts",
  "apps/web/app/lib/app-shell/theme.ts",
  "apps/web/app/lib/auth/askToJoin.ts",
  "apps/web/app/lib/i18n/documentLanguage.ts",
  "apps/web/app/lib/i18n/locale.ts",
  "apps/web/app/lib/i18n/messageText.ts",
  "apps/web/app/lib/i18n/useText.tsx",
  "apps/web/app/lib/marketing/noindex.ts",
  "apps/web/app/lib/security-headers/csp.ts",
  "apps/web/app/lib/sync/startup.ts",
  "packages/data/src/i18n/plainLimit.ts",
  "packages/data/src/utils/deployedEnvs.ts",
  "packages/ui/src/LoadingMark.tsx",
  "packages/ui/src/LogoTile.tsx",
  "packages/ui/src/kit.tsx",
];
const isRootHelper = (id) =>
  ROOT_LIBS.test(id) || ROOT_HELPERS.some((path) => id.replaceAll("\\", "/").endsWith(`/${path}`));
/** The client entry: every page loads what it imports. */
const ENTRY = /[\\/]apps[\\/]web[\\/]app[\\/]entry\.client\.tsx(\?|$)/;
/** What the entry and the root route load, before any route. */
const STARTUP = /[\\/]apps[\\/]web[\\/]app[\\/](root|entry\.client)\.tsx(\?|$)/;
/** The /app layout: every /app page loads it. */
const SHELL = /[\\/]routes[\\/]app[\\/]layout[\\/]route\.tsx(\?|$)/;
/** The group layout: every page of a group loads it. */
const GROUP_SHELL = /[\\/]routes[\\/]app[\\/]groups[\\/]layout[\\/]route\.tsx(\?|$)/;
/** The first /app load: the shell, then the timeline or /app's home. */
const LANDING = /[\\/]routes[\\/]app[\\/](layout|groups[\\/]layout|groups[\\/]timeline|home)[\\/]route\.tsx(\?|$)/;

/** The first /app load with the frame's lazy parts (routes/app/layout/), which load as it does. */
const LANDING_ICONS = new RegExp(`${LANDING.source}|[\\\\/]routes[\\\\/]app[\\\\/]layout[\\\\/]`);

/** The helper groups, by what reaches them first: the /app layout, the group layout, the timeline or /app's home. */
const HELPERS = ["app-helpers", "group-helpers", "landing-helpers"];

/** An area's label maps (not the index, which brings them all). */
const LABELS = /[\\/]packages[\\/]data[\\/]src[\\/]i18n[\\/]en[\\/]labels[\\/](?!index\.)(\w+)\.ts$/;
/** The areas whose labels the /app layout reads. A list: the module graph can't tell, its barrels reach them all. */
const LAYOUT_LABELS = ["calendars", "carePeriods", "conditions", "medicationTypes", "providers", "roles", "timeline", "vitals"];

/** Whether a module's static importers lead up to a module matching `target`. */
export function reaches(target, id, getModuleInfo) {
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const current = queue.shift();
    if (target.test(current)) return true;
    for (const importer of getModuleInfo(current)?.importers ?? []) {
      if (!seen.has(importer)) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return false;
}

/**
 * The helper group a module joins (`HELPERS`), else null:
 * our own non-route code (not text) that only the app reaches, that the first /app load
 * reaches, and whose imports are each loaded at startup or a helper too.
 */
export function helperGroups() {
  const memo = new Map();
  const deciding = new Set(); // the modules being decided: an import cycle assumes yes
  let assumed = false; // an answer leaned on that assumption: not memoised until its cycle is decided
  const helper = (id, get) => {
    if (memo.has(id)) return memo.get(id);
    if (deciding.has(id)) {
      assumed = true;
      return true;
    }
    deciding.add(id);
    const outer = assumed;
    assumed = false;
    const kinds = OURS.test(id) && !ROUTE_OR_QUERY.test(id) && !TEXT.test(id) ? pageKinds(id, get) : new Set();
    const yes =
      kinds.size === 1 &&
      kinds.has("app") &&
      reaches(LANDING, id, get) &&
      (get(id)?.importedIds ?? []).every(
        (dep) => LABELS.test(dep) || reaches(STARTUP, dep, get) || helper(dep, get),
      );
    deciding.delete(id);
    if (!yes || !assumed || deciding.size === 0) memo.set(id, yes);
    assumed = outer || (yes && assumed && deciding.size > 0);
    return yes;
  };
  return (id, get) => {
    if (!helper(id, get)) return null;
    if (reaches(SHELL, id, get)) return "app-helpers";
    return reaches(GROUP_SHELL, id, get) ? "group-helpers" : "landing-helpers";
  };
}

/**
 * Whether a module joins `entry-helpers`: our own code (not text) that the client entry reaches, whose imports,
 * all the way down, are such code or React.
 */
export function isEntryHelper(id, getModuleInfo) {
  const ours = (m) => OURS.test(m) && !ROUTE_OR_QUERY.test(m) && !TEXT.test(m) && !LABELS.test(m) && !STARTUP.test(m);
  if (!ours(id) || !reaches(ENTRY, id, getModuleInfo)) return false;
  const seen = new Set([id]);
  for (const current of seen) {
    if (REACT.test(current)) continue;
    if (!ours(current)) return false;
    for (const dep of getModuleInfo(current)?.importedIds ?? []) seen.add(dep);
  }
  return true;
}

/** The chunk an area's label maps join ("labels" when the /app layout reads them, else "labels-pages"), else null. */
export function labelGroup(id) {
  const area = LABELS.exec(id)?.[1];
  if (!area) return null;
  return LAYOUT_LABELS.includes(area) ? "labels" : "labels-pages";
}

/** A React Router client route module (its build id carries this query). */
const isRouteModule = (id) => id.includes("?__react-router-build-client-route");

/** The icon a lucide module is (`pill` for …/icons/pill.mjs), else null. */
export const iconOf = (id) => LUCIDE_ICON.exec(id)?.[1] ?? null;

/** The names a module imports from lucide-react (`import { A, B as C } from "lucide-react"`: A, B). */
export function lucideNamesIn(code) {
  const names = [];
  for (const [, type, list] of code.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g)) {
    if (type) continue;
    for (const spec of list.split(",")) {
      const name = spec.trim().split(/\s+as\s+/)[0];
      if (name && !name.startsWith("type ")) names.push(name);
    }
  }
  return names;
}

/** The barrel's exports: name → icon (`Pill`, `PillIcon`, `LucidePill` → `pill`). */
export function barrelIcons(code) {
  const icons = new Map();
  for (const [, list, icon] of code.matchAll(/export\s*\{([^}]*)\}\s*from\s*["']\.\/icons\/([\w-]+)\.mjs["']/g)) {
    for (const spec of list.split(",")) {
      const name = spec.trim().split(/\s+as\s+/)[1];
      if (name) icons.set(name, icon);
    }
  }
  return icons;
}

/**
 * The kinds of page that reach a module: up its static importers to the route
 * modules and the entry (a module nothing imports statically); a lazily loaded
 * component (no static importers, not a route) is reached by whoever imports it.
 */
export function pageKinds(id, getModuleInfo) {
  const kinds = new Set();
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const current = queue.shift();
    const info = getModuleInfo(current);
    let importers = info?.importers ?? [];
    if (importers.length === 0) {
      if (isRouteModule(current) || !info?.dynamicImporters?.length) kinds.add(routeKind(current));
      else importers = info.dynamicImporters;
    }
    for (const importer of importers) {
      if (!seen.has(importer)) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return kinds;
}

/** The group of an icon whose importing modules are `users`. */
export function iconGroup(users, getModuleInfo) {
  const kinds = new Set(users.flatMap((u) => [...pageKinds(u, getModuleInfo)]));
  if (kinds.has("public")) return "icons-public";
  if (kinds.has("marketing")) return "icons-marketing";
  return users.some((u) => reaches(LANDING_ICONS, u, getModuleInfo)) ? "icons" : "icons-pages";
}

/**
 * The chunks that import each other in a ring, `[]` when none: one of them runs before what it needs is there, and
 * the page stays blank (the iPhone app, 2026-12-24), though every test of the source passes.
 * `chunks`: file name → the files it imports at load (not lazily).
 */
export function chunkCycle(chunks) {
  const done = new Set();
  const walk = (file, path) => {
    if (path.includes(file)) return path.slice(path.indexOf(file));
    if (done.has(file)) return null;
    for (const next of chunks[file] ?? []) {
      const ring = walk(next, [...path, file]);
      if (ring) return ring;
    }
    done.add(file);
    return null;
  };
  for (const file of Object.keys(chunks)) {
    const ring = walk(file, []);
    if (ring) return ring;
  }
  return [];
}

/** The plugins that record lucide imports and set the entry signatures, and the `codeSplitting` option they feed, for both client builds. */
export function clientChunks() {
  const imports = new Map(); // module id → the names it imports from lucide-react
  let barrel = new Map(); // name → icon
  const users = (icon) =>
    [...imports].filter(([, names]) => names.some((n) => barrel.get(n) === icon)).map(([id]) => id);

  /** @type {import("vite").Plugin} */
  const plugin = {
    name: "caretook:lucide-imports",
    apply: "build",
    enforce: "pre",
    applyToEnvironment: (environment) => environment.name === "client",
    transform(code, id) {
      if (LUCIDE_BARREL.test(id)) barrel = barrelIcons(code);
      else if (!LUCIDE.test(id) && code.includes("lucide-react")) {
        const names = lucideNamesIn(code);
        if (names.length) imports.set(id, names);
      }
      return null;
    },
  };

  // The helper groups skip their modules' dependencies, which Rolldown refuses
  // under React Router's `exports-only`.
  /** @type {import("vite").Plugin} */
  const entrySignatures = {
    name: "caretook:entry-signatures",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    options: (options) => ({ ...options, preserveEntrySignatures: "allow-extension" }),
  };

  // Refused at the build, where it is seen, not on a phone.
  /** @type {import("vite").Plugin} */
  const noCycles = {
    name: "caretook:no-chunk-cycles",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((one) => one.type === "chunk");
      const ring = chunkCycle(Object.fromEntries(chunks.map((one) => [one.fileName, one.imports])));
      if (ring.length)
        this.error(
          `these chunks import each other, so the app may not start: ${ring.join(" → ")}. A helper that reads a catalog is the likeliest cause (scripts/build/chunks.mjs)`,
        );
    },
  };

  // Each icon's group, once. lucide-react's own code goes with the public icons.
  const groupOf = new Map();
  const group = (id, ctx) => {
    if (!groupOf.has(id)) {
      const icon = iconOf(id);
      groupOf.set(id, icon ? iconGroup(users(icon), (m) => ctx.getModuleInfo(m)) : "icons-public");
    }
    return groupOf.get(id);
  };
  // One group per chunk, the public ones first: a group takes its modules'
  // dependencies, so `icons` would otherwise take lucide's own code with it.
  const iconsGroup = (name, priority) => ({
    name: (id, ctx) => (group(id, ctx) === name ? name : null),
    debugName: name,
    test: LUCIDE,
    priority,
  });
  const helperOf = helperGroups();
  const entryHelpers = new Map(); // module id → whether it's one, asked once
  const inEntryHelpers = (id, ctx) => {
    if (!entryHelpers.has(id)) entryHelpers.set(id, isEntryHelper(id, (m) => ctx.getModuleInfo(m)));
    return entryHelpers.get(id);
  };
  const codeSplitting = {
    groups: [
      { name: "react", test: REACT, priority: 3 },
      { name: "router", test: ROUTER, includeDependenciesRecursively: false, priority: 0 },
      { name: "i18n", test: I18N, includeDependenciesRecursively: false, priority: 0 },
      {
        name: (id) => (isRootHelper(id) ? "root-helpers" : null),
        debugName: "root-helpers",
        includeDependenciesRecursively: false,
        priority: 0,
      },
      iconsGroup("icons-public", 2),
      iconsGroup("icons-marketing", 1),
      iconsGroup("icons", 0),
      iconsGroup("icons-pages", 0),
      ...["labels", "labels-pages"].map((name) => ({
        name: (id) => (labelGroup(id) === name ? name : null),
        debugName: name,
        test: LABELS,
        includeDependenciesRecursively: false,
        priority: 0,
      })),
      {
        name: (id, ctx) => (inEntryHelpers(id, ctx) ? "entry-helpers" : null),
        debugName: "entry-helpers",
        includeDependenciesRecursively: false,
        priority: -1,
      },
      ...HELPERS.map((name) => ({
        name: (id, ctx) => (helperOf(id, (m) => ctx.getModuleInfo(m)) === name ? name : null),
        debugName: name,
        includeDependenciesRecursively: false,
        priority: -1,
      })),
    ],
  };
  return { plugins: [plugin, entrySignatures, noCycles], codeSplitting };
}
