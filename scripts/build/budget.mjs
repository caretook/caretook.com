// The bundle budget, pure: checkBudget(listing, budget) → violations.
//
// A listing (manifest.mjs) names the initial chunks of each group (the entry,
// the root route, the /app shell), what's in each of them, and the modules of
// every chunk of the build:
//   { groups: { <name>: [chunk, …] }, chunks: { <chunk>: { gzip, modules: [id, …] } },
//     modules: { <chunk>: [id, …] },
//     textImporters: { <English namespace's id>: [id, …] },
//     styles: { <stylesheet>: its text } }
// A budget (budget.json):
//   { forbidden: [prefix, …], forbiddenIn: [group, …], forbiddenFor: { <group>: [prefix, …] },
//     ceilings: { <group>: gzip bytes },
//     together: { <prefix>: [chunk name, …] }, keepOut: { <group>: [chunk name, …] }, noRoutesIn: [group, …],
//     textIn: { <group>: [namespace, …] }, lazyOnly: [prefix, …], forbiddenCss: [selector part, …] }
// A forbidden prefix matches a module's package name (`@tiptap/starter-kit`,
// `yjs`) or, for our own files, its repo-relative path. A `forbiddenFor` group also holds none of
// its own list's (the home page none of the demo's start page: the budget's build isn't the demo's,
// the one build that renders it there). A `together` package
// (lucide-react's icons, B-960) is only in the named chunks of the whole build
// (a chunk's name is its file's, less the hash: `icons` for assets/icons-C02J4h90.js),
// one chunk each, not split across many small ones. A `keepOut` group loads
// none of the named chunks (the public pages and the app's icons, B-966). A
// `noRoutesIn` group holds no route's own code (apps/web/app/routes/): routes stay lazy.
// A `textIn` group holds no English namespace (packages/data/src/i18n/en/, but
// the label maps) other than the named ones: a namespace is one module, loaded
// with the routes that use it, unless one file the group loads imports it, which
// brings all of it. A `lazyOnly` prefix (matched like `forbidden`) is in no chunk of the `pages` group,
// the first load of any route: its modules only load on demand, from a dynamic import.
// A module of the `app-helpers` chunk is such a file too, as
// what it imports loads with the group. A `forbiddenCss` part is in no stylesheet of the build, spaces
// aside: `:has(>:nth-child(` makes Safari's engine recheck the page on every element that comes or goes.

/** The package a module id belongs to (`@scope/name` or `name`), else the id itself. */
export function packageOf(id) {
  const at = id.lastIndexOf("node_modules/");
  if (at < 0) return id;
  const parts = id.slice(at + "node_modules/".length).split("/");
  return parts[0].startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** A module id's path in the repo (ids are absolute), or the id itself when it isn't ours. */
export function repoPath(id) {
  if (id.includes("node_modules/")) return id;
  return /^(?:.*\/)?((?:apps|packages)\/[\w-]+\/(?:app|src)\/.*)$/.exec(id.replaceAll("\\", "/"))?.[1] ?? id;
}

/** The English namespace a module is (`common` for packages/data/src/i18n/en/common.ts), else null. A label map isn't one. */
export function namespaceOf(id) {
  return /^packages\/data\/src\/i18n\/en\/(?!labels\/)(.+?)\.ts(?:\?|$)/.exec(repoPath(id))?.[1] ?? null;
}

/**
 * A module of a route (apps/web/app/routes/…, React Router's route chunks included). The marketing site's
 * page list and the browser's page choice are pure and the client entry reads them, so they aren't route content.
 */
export const isRouteModule = (id) =>
  /(^|[\\/])app[\\/]routes[\\/]/.test(id) && !/[\\/]routes[\\/]marketing[\\/]site[\\/](pages|browserPage)\.ts$/.test(id);

/** A chunk's name: its file name less the directory, the hash and `.js` (`assets/icons-C02J4h90.js`: `icons`). */
export const chunkName = (file) => file.replace(/^.*\//, "").replace(/-[\w-]{8}\.js$/, "");

/**
 * Violations: `{ kind: "forbidden", group, chunk, module, pattern }`, `{ kind: "size", group, size, limit }`,
 * `{ kind: "split", pattern, chunks }`, `{ kind: "keepOut", group, chunk }`,
 * `{ kind: "css", file, pattern }`, `{ kind: "route", group, chunk, module }`, `{ kind: "lazy", chunk, module, pattern }` and `{ kind: "text", group, chunk, namespace, importers }` (the group's
 * modules that import it, else every one that does).
 */
export function checkBudget(listing, budget) {
  const violations = [];
  const forbidden = (group, patterns) => {
    for (const chunk of listing.groups[group] ?? []) {
      for (const module of listing.chunks[chunk]?.modules ?? []) {
        const name = repoPath(packageOf(module));
        const pattern = patterns.find((p) => name.startsWith(p));
        if (pattern) violations.push({ kind: "forbidden", group, chunk, module, pattern });
      }
    }
  };
  for (const group of budget.forbiddenIn ?? Object.keys(listing.groups)) forbidden(group, budget.forbidden ?? []);
  for (const [group, patterns] of Object.entries(budget.forbiddenFor ?? {})) forbidden(group, patterns);
  for (const [group, limit] of Object.entries(budget.ceilings ?? {})) {
    const size = groupSize(listing, group);
    if (size > limit) violations.push({ kind: "size", group, size, limit });
  }
  for (const [pattern, names] of Object.entries(budget.together ?? {})) {
    const chunks = Object.keys(listing.modules ?? {}).filter((chunk) =>
      listing.modules[chunk].some((m) => packageOf(m).startsWith(pattern)),
    );
    const named = (name) => chunks.filter((chunk) => chunkName(chunk) === name);
    if (chunks.some((chunk) => !names.includes(chunkName(chunk))) || names.some((n) => named(n).length > 1))
      violations.push({ kind: "split", pattern, chunks });
  }
  for (const [group, names] of Object.entries(budget.keepOut ?? {})) {
    for (const chunk of listing.groups[group] ?? []) {
      if (names.includes(chunkName(chunk))) violations.push({ kind: "keepOut", group, chunk });
    }
  }
  for (const group of budget.noRoutesIn ?? []) {
    for (const chunk of listing.groups[group] ?? []) {
      const module = listing.chunks[chunk]?.modules.find(isRouteModule);
      if (module) violations.push({ kind: "route", group, chunk, module });
    }
  }
  for (const chunk of listing.groups.pages ?? []) {
    for (const module of listing.chunks[chunk]?.modules ?? []) {
      const name = repoPath(packageOf(module));
      const pattern = (budget.lazyOnly ?? []).find((p) => name.startsWith(p));
      if (pattern) violations.push({ kind: "lazy", chunk, module, pattern });
    }
  }
  for (const [group, names] of Object.entries(budget.textIn ?? {})) {
    const chunks = listing.groups[group] ?? [];
    const loaded = new Set(chunks.flatMap((chunk) => listing.chunks[chunk]?.modules ?? []));
    for (const chunk of chunks) {
      for (const module of listing.chunks[chunk]?.modules ?? []) {
        const namespace = namespaceOf(module);
        if (namespace === null || names.includes(namespace)) continue;
        const all = listing.textImporters?.[module] ?? [];
        const inGroup = all.filter((id) => loaded.has(id));
        const importers = (inGroup.length ? inGroup : all).map(repoPath);
        violations.push({ kind: "text", group, chunk, namespace, importers });
      }
    }
  }
  for (const [file, text] of Object.entries(listing.styles ?? {})) {
    const tight = text.replace(/\s+/g, "");
    for (const pattern of budget.forbiddenCss ?? [])
      if (tight.includes(pattern)) violations.push({ kind: "css", file, pattern });
  }
  return violations;
}

/** The gzip bytes of a group's initial chunks. */
export function groupSize(listing, group) {
  return (listing.groups[group] ?? []).reduce((sum, chunk) => sum + (listing.chunks[chunk]?.gzip ?? 0), 0);
}

/** A module id without the pnpm store prefix, or our own file's path in the repo. */
const shortId = (id) =>
  id.includes("node_modules/") ? id.slice(id.lastIndexOf("node_modules/") + "node_modules/".length) : repoPath(id);

export function formatViolation(v) {
  if (v.kind === "forbidden") return `${v.group}: ${v.chunk} contains ${shortId(v.module)} (forbidden: ${v.pattern})`;
  if (v.kind === "lazy")
    return `pages: ${v.chunk} contains ${shortId(v.module)}, in a page's first load (lazy only: ${v.pattern})`;
  if (v.kind === "split")
    return `${v.pattern} is outside its named chunks, or split, across ${v.chunks.length} chunks: ${v.chunks.join(", ")}`;
  if (v.kind === "keepOut") return `${v.group}: loads ${v.chunk}, kept out of it`;
  if (v.kind === "css") return `${v.file} holds a slow selector: ${v.pattern}`;
  if (v.kind === "route") return `${v.group}: ${v.chunk} contains the route module ${v.module}`;
  if (v.kind === "text")
    return `${v.group}: ${v.chunk} contains the text of ${v.namespace} (not in textIn), imported by ${v.importers.join(", ") || "no module we know of"}`;
  return `${v.group}: ${v.size} B gzip is over its ${v.limit} B ceiling`;
}

/** The table `pnpm build:budget` prints: group, chunks, size, limit. */
export function formatTable(listing, budget) {
  const rows = [["group", "chunks", "gzip", "limit"]];
  for (const group of Object.keys(listing.groups)) {
    const limit = budget.ceilings?.[group];
    rows.push([
      group,
      String(listing.groups[group].length),
      `${groupSize(listing, group)} B`,
      limit === undefined ? "-" : `${limit} B`,
    ]);
  }
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((c, i) => c.padEnd(widths[i])).join("  ").trimEnd()).join("\n");
}
