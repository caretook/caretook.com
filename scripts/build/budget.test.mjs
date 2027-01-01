import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  checkBudget,
  chunkName,
  formatTable,
  formatViolation,
  isRouteModule,
  namespaceOf,
  packageOf,
  repoPath,
} from "./budget.mjs";
import { buildListing, parseRouteManifest, stableGzip, textImportersOf } from "./manifest.mjs";

const budget = {
  forbidden: ["@tiptap/", "yjs", "y-", "prosemirror-", "@powersync/"],
  forbiddenIn: ["entry", "app"],
  ceilings: { entry: 100, app: 300 },
};
const listing = (over = {}) => ({
  groups: { entry: ["entry.js"], root: ["entry.js", "root.js"], app: ["entry.js", "root.js", "app.js"] },
  chunks: {
    "entry.js": { gzip: 60, modules: ["/r/node_modules/.pnpm/react@19/node_modules/react/index.js"] },
    "root.js": { gzip: 40, modules: ["/r/apps/web/app/root.tsx"] },
    "app.js": { gzip: 50, modules: ["/r/apps/web/app/routes/app/layout/route.tsx"] },
    ...over,
  },
});

describe("checkBudget", () => {
  it("passes a clean listing", () => {
    expect(checkBudget(listing(), budget)).toEqual([]);
  });

  it("reports a forbidden module in the entry with its chunk", () => {
    const l = listing({
      "entry.js": { gzip: 60, modules: ["/r/node_modules/.pnpm/x/node_modules/@tiptap/react/dist/index.js"] },
    });
    const v = checkBudget(l, budget);
    expect(v).toContainEqual({
      kind: "forbidden",
      group: "entry",
      chunk: "entry.js",
      module: "/r/node_modules/.pnpm/x/node_modules/@tiptap/react/dist/index.js",
      pattern: "@tiptap/",
    });
    // The entry is in the app shell too, so the shell reports it as well.
    expect(v.map((x) => x.group)).toEqual(["entry", "app"]);
  });

  it("reports a forbidden module in an app shell chunk only", () => {
    const l = listing({
      "app.js": { gzip: 50, modules: ["/r/node_modules/.pnpm/y/node_modules/yjs/dist/yjs.mjs"] },
    });
    const v = checkBudget(l, budget);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ group: "app", chunk: "app.js", pattern: "yjs" });
  });

  it("names one of our own files by its path in the repo", () => {
    const path = "apps/web/app/lib/sync/schema.ts";
    const l = listing({ "app.js": { gzip: 50, modules: [`/Users/x/caretook/${path}`] } });
    const [v] = checkBudget(l, { forbidden: [path], forbiddenIn: ["app"] });
    expect(formatViolation(v)).toContain(`contains ${path} `);
  });

  it("matches package names, not substrings", () => {
    const l = listing({
      "root.js": { gzip: 40, modules: ["/r/node_modules/.pnpm/a/node_modules/array-flatten/index.js"] },
    });
    expect(checkBudget(l, budget)).toEqual([]);
    const p = listing({
      "root.js": { gzip: 40, modules: ["/r/node_modules/.pnpm/a/node_modules/@powersync/web/index.js"] },
    });
    // root isn't checked on its own, but the app shell includes it.
    expect(checkBudget(p, budget).map((v) => v.group)).toEqual(["app"]);
  });

  it("reports a group over its ceiling", () => {
    const l = listing({ "root.js": { gzip: 200, modules: [] } });
    expect(checkBudget(l, budget)).toEqual([{ kind: "size", group: "app", size: 310, limit: 300 }]);
  });
});

describe("checkBudget: chunk shape (B-960, B-966)", () => {
  const icon = (name) => `/r/node_modules/.pnpm/l/node_modules/lucide-react/dist/esm/icons/${name}.mjs`;
  const route = "/r/apps/web/app/routes/app/groups/timeline/route.tsx?route-chunk=main";
  const shape = {
    together: { "lucide-react": ["icons", "icons-marketing", "icons-public"] },
    keepOut: { public: ["icons"], "sign-in": ["icons-marketing"] },
    noRoutesIn: ["entry"],
  };
  // The /app load: the app's icons in one chunk, beside the public pages' two.
  const modules = {
    "assets/icons-C02J4h90.js": [icon("pill"), icon("clock")],
    "assets/icons-public-CdgxWiiZ.js": [icon("x")],
    "assets/icons-marketing-DdVPgD5j.js": [icon("bot")],
    "app.js": [route],
  };
  const pages = (publicChunks, signIn = []) => ({
    ...listing(),
    groups: { ...listing().groups, public: ["entry.js", ...publicChunks], "sign-in": ["entry.js", ...signIn] },
    modules,
  });

  it("passes the app's icons in one chunk the public pages don't load", () => {
    const l = pages(
      ["assets/icons-public-CdgxWiiZ.js", "assets/icons-marketing-DdVPgD5j.js"],
      ["assets/icons-public-CdgxWiiZ.js"],
    );
    expect(checkBudget(l, shape)).toEqual([]);
  });

  it("reports a public page that loads the app's icons chunk", () => {
    const v = checkBudget(pages(["assets/icons-C02J4h90.js"]), shape);
    expect(v).toEqual([{ kind: "keepOut", group: "public", chunk: "assets/icons-C02J4h90.js" }]);
    expect(formatViolation(v[0])).toBe("public: loads assets/icons-C02J4h90.js, kept out of it");
  });

  it("reports sign-in loading the marketing pages' icons", () => {
    const v = checkBudget(pages([], ["assets/icons-marketing-DdVPgD5j.js"]), shape);
    expect(v).toEqual([{ kind: "keepOut", group: "sign-in", chunk: "assets/icons-marketing-DdVPgD5j.js" }]);
  });

  it("reports the app's icons split across chunks", () => {
    const l = { ...pages([]), modules: { ...modules, "assets/icons-Bx9kL2mQ.js": [icon("tag")] } };
    const v = checkBudget(l, shape);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ kind: "split", pattern: "lucide-react" });
    expect(formatViolation(v[0])).toMatch(/lucide-react is outside its named chunks, or split, across 4 chunks/);
  });

  it("reports an icon outside the named chunks", () => {
    const l = { ...pages([]), modules: { ...modules, "pill.js": [icon("pill")] } };
    expect(checkBudget(l, shape)).toEqual([
      { kind: "split", pattern: "lucide-react", chunks: [...Object.keys(modules).slice(0, 3), "pill.js"] },
    ]);
  });

  it("names a chunk by its file, less the hash", () => {
    expect(chunkName("assets/icons-C02J4h90.js")).toBe("icons");
    expect(chunkName("assets/icons-public-B4S4-dEs.js")).toBe("icons-public");
    expect(chunkName("assets/icons-marketing-Dd_PgD5j.js")).toBe("icons-marketing");
  });

  it("reports a route's own code merged into the entry", () => {
    const l = listing({ "entry.js": { gzip: 60, modules: ["/r/apps/web/app/entry.client.tsx", route] } });
    const v = checkBudget(l, shape);
    expect(v).toEqual([{ kind: "route", group: "entry", chunk: "entry.js", module: route }]);
    // The root route and our shared code aren't route modules.
    expect(isRouteModule("/r/apps/web/app/root.tsx")).toBe(false);
    expect(isRouteModule("/r/apps/web/app/routes/marketing/site/pages.ts")).toBe(false);
    expect(isRouteModule("/r/apps/web/app/routes/marketing/site/browserPage.ts")).toBe(false);
    expect(isRouteModule("/r/apps/web/app/routes/marketing/site/meta.ts")).toBe(true);
    expect(isRouteModule("/r/apps/web/app/lib/core/api.ts")).toBe(false);
  });
});

describe("checkBudget: our own files and text", () => {
  const en = (name) => `/r/packages/data/src/i18n/en/${name}.ts`;
  const liveNow = "/r/apps/web/app/lib/live-notes/liveNow.ts";
  const page = "/r/apps/web/app/routes/app/groups/todos/route.tsx";
  const rules = { textIn: { entry: ["common"], app: ["common", "frame"] } };
  const withText = (modules) => ({ ...listing({ "app.js": { gzip: 50, modules } }), textImporters: {} });

  it("reports a namespace outside textIn, and who in the group imports it", () => {
    const l = { ...withText([liveNow, en("todos")]), textImporters: { [en("todos")]: [liveNow, page] } };
    const v = checkBudget(l, rules);
    expect(v).toEqual([
      {
        kind: "text",
        group: "app",
        chunk: "app.js",
        namespace: "todos",
        importers: ["apps/web/app/lib/live-notes/liveNow.ts"],
      },
    ]);
    expect(formatViolation(v[0])).toBe(
      "app: app.js contains the text of todos (not in textIn), imported by apps/web/app/lib/live-notes/liveNow.ts",
    );
  });

  it("passes an allowed namespace, the label maps, and one only a route's chunk holds", () => {
    const l = {
      ...withText([en("common"), en("frame"), en("labels/vitals")]),
      modules: { "app.js": [en("frame")], "todos.js": [page, en("todos")] },
    };
    expect(checkBudget(l, rules)).toEqual([]);
  });

  it("reports an app namespace in the entry, and a module of app-helpers that imports one", () => {
    const inEntry = listing({ "entry.js": { gzip: 60, modules: [en("frame")] } });
    expect(checkBudget(inEntry, rules).map((v) => [v.group, v.namespace])).toEqual([["entry", "frame"]]);
    // What the helpers import loads with the group, whichever chunk it's in.
    const helpers = {
      ...listing({ "assets/app-helpers-C2lmwHLk.js": { gzip: 1, modules: [liveNow] }, "t.js": { gzip: 1, modules: [en("todos")] } }),
      groups: { app: ["assets/app-helpers-C2lmwHLk.js", "t.js"] },
      textImporters: { [en("todos")]: [liveNow, page] },
    };
    expect(checkBudget(helpers, rules)).toMatchObject([{ chunk: "t.js", importers: [repoPath(liveNow)] }]);
  });

  it("reports a forbidden file of ours by its path in the repo", () => {
    const pattern = "apps/web/app/lib/i18n/RichText.tsx";
    const l = withText([`/Users/x/apps/r/.loops/1/${pattern}`]);
    expect(checkBudget(l, { forbidden: [pattern], forbiddenIn: ["entry", "app"] })).toMatchObject([
      { kind: "forbidden", group: "app", chunk: "app.js", pattern },
    ]);
  });

  it("tells a namespace from a label map and everything else", () => {
    expect(namespaceOf(en("common"))).toBe("common");
    expect(namespaceOf(en("labels/vitals"))).toBeNull();
    expect(namespaceOf("/r/packages/data/src/i18n/es/common.ts")).toBeNull();
    expect(repoPath("/r/node_modules/a/packages/b/src/c.js")).toBe("/r/node_modules/a/packages/b/src/c.js");
  });

  it("looks through the index for a namespace's importers, by the names they use", () => {
    const index = "/r/packages/data/src/i18n/index.ts";
    const words = "/r/packages/data/src/domain/words.ts";
    const modules = {
      [en("todos")]: { importers: [index, words] },
      [index]: { importers: [liveNow, page] },
      [liveNow]: { importers: [], code: `import { todos } from "x"; todos;` },
      [page]: { importers: [], code: `import { common } from "x"; common;` },
    };
    expect(textImportersOf([en("todos"), liveNow], (id) => modules[id])).toEqual({ [en("todos")]: [liveNow, words] });
  });
});

describe("checkBudget: lazy-only modules", () => {
  const tiptap = "/r/node_modules/.pnpm/x/node_modules/@tiptap/core/dist/index.js";
  const lazy = { lazyOnly: ["@tiptap/", "prosemirror-"] };
  const withPages = (pages, chunks) => ({
    groups: { pages },
    chunks: Object.fromEntries(pages.map((c) => [c, { gzip: 1, modules: chunks[c] ?? [] }])),
  });

  it("reports the editor in a chunk of a page's first load, naming chunk and module", () => {
    const v = checkBudget(withPages(["a.js", "b.js"], { "b.js": [tiptap] }), lazy);
    expect(v).toEqual([{ kind: "lazy", chunk: "b.js", module: tiptap, pattern: "@tiptap/" }]);
    expect(formatViolation(v[0])).toMatch(/b\.js.*@tiptap\/core/);
  });

  it("passes the editor only in a dynamically loaded chunk, and yjs in a page", () => {
    const l = withPages(["a.js"], { "a.js": ["/r/node_modules/.pnpm/y/node_modules/yjs/dist/yjs.mjs"] });
    l.modules = { "a.js": [], "editor.js": [tiptap] };
    expect(checkBudget(l, lazy)).toEqual([]);
  });
});

describe("checkBudget: slow selectors", () => {
  const { forbiddenCss } = JSON.parse(readFileSync(new URL("./budget.json", import.meta.url), "utf8"));

  it("refuses a :has() on a child's place, nested or flat, spaced or not", () => {
    for (const text of [
      ".alert{display:grid;&:has(>:nth-child(2)){grid-template-columns:auto}}",
      ".alert:has( > :nth-child(3)) { display: grid; }",
    ]) {
      const found = checkBudget({ ...listing(), styles: { "assets/root.css": text } }, { ...budget, forbiddenCss });
      expect(found, text).toEqual([{ kind: "css", file: "assets/root.css", pattern: ":has(>:nth-child(" }]);
      expect(formatViolation(found[0])).toContain("assets/root.css");
    }
  });

  it("passes another :has()", () => {
    const styles = { "assets/root.css": ".row:has(>a:active){color:red}" };
    expect(checkBudget({ ...listing(), styles }, { ...budget, forbiddenCss })).toEqual([]);
  });
});

describe("packageOf", () => {
  it("names the package, scoped or not, or keeps our own path", () => {
    expect(packageOf("/r/node_modules/.pnpm/p/node_modules/@tiptap/core/dist/a.js")).toBe("@tiptap/core");
    expect(packageOf("/r/node_modules/.pnpm/p/node_modules/yjs/dist/a.js")).toBe("yjs");
    expect(packageOf("/r/apps/web/app/root.tsx")).toBe("/r/apps/web/app/root.tsx");
  });
});

describe("buildListing", () => {
  const routeManifest = parseRouteManifest(
    `window.__reactRouterManifest={"entry":{"module":"/assets/e.js","imports":["/assets/r.js"]},"routes":{` +
      `"root":{"id":"root","module":"/assets/root.js","imports":["/assets/r.js"]},` +
      `"app":{"id":"app","parentId":"root","module":"/assets/app.js","imports":["/assets/r.js","/assets/x.js"]},` +
      `"routes/app/home/route":{"id":"routes/app/home/route","parentId":"app","module":"/assets/ah.js","imports":[]},` +
      `"group":{"id":"group","parentId":"app","module":"/assets/g.js","imports":["/assets/x.js"]},` +
      `"routes/account/invite/route":{"id":"routes/account/invite/route","parentId":"root","module":"/assets/inv.js","imports":[]},` +
      `"marketing":{"id":"marketing","parentId":"root","module":"/assets/m.js","imports":[]},` +
      `"routes/marketing/home/route":{"id":"routes/marketing/home/route","parentId":"marketing","module":"/assets/mh.js","imports":["/assets/im.js"]},` +
      `"routes/sign-in":{"id":"routes/sign-in","parentId":"root","module":"/assets/si.js","imports":["/assets/ip.js"]}}};`,
  );
  const chunkModules = Object.fromEntries(
    ["e", "r", "root", "app", "x", "ah", "g", "inv", "m", "mh", "im", "si", "ip"].map((c) => [`assets/${c}.js`, []]),
  );

  it("lists the entry, root and /app shell chunks once each, with sizes and modules", () => {
    const l = buildListing({ routeManifest, chunkModules: { ...chunkModules, "assets/e.js": ["a"] }, gzipOf: () => 10 });
    expect(l.groups.entry).toEqual(["assets/e.js", "assets/r.js"]);
    expect(l.groups.root).toEqual(["assets/e.js", "assets/r.js", "assets/root.js"]);
    expect(l.groups.app).toEqual(["assets/e.js", "assets/r.js", "assets/root.js", "assets/app.js", "assets/x.js"]);
    expect(l.groups.group).toEqual([...l.groups.app, "assets/g.js"]);
    expect(l.groups["app-home"]).toEqual([...l.groups.app, "assets/ah.js"]);
    expect(l.chunks["assets/e.js"]).toEqual({ gzip: 10, modules: ["a"] });
    // Every chunk's modules, for the build-wide rules (`together`).
    expect(l.modules["assets/x.js"]).toEqual([]);
  });

  it("lists what / and /sign-in load, and every public page's chunks (B-966)", () => {
    const l = buildListing({ routeManifest, chunkModules, gzipOf: () => 10 });
    const base = ["assets/e.js", "assets/r.js", "assets/root.js"];
    expect(l.groups.home).toEqual([...base, "assets/m.js", "assets/mh.js", "assets/im.js"]);
    expect(l.groups["sign-in"]).toEqual([...base, "assets/si.js", "assets/ip.js"]);
    // Not the /app layout or its pages, nor invite (it counts as the app: chunks.mjs).
    expect(l.groups.public.toSorted()).toEqual(
      [...base, "assets/m.js", "assets/mh.js", "assets/im.js", "assets/si.js", "assets/ip.js"].toSorted(),
    );
  });

  it("lists the first load of every route as pages", () => {
    const l = buildListing({ routeManifest, chunkModules, gzipOf: () => 10 });
    expect(l.groups.pages).toEqual(expect.arrayContaining(["assets/ah.js", "assets/inv.js", "assets/mh.js", "assets/si.js"]));
    expect(new Set(l.groups.pages).size).toBe(l.groups.pages.length);
  });

  it("refuses a manifest without /app's own page, whose rules would pass unseen", () => {
    const { "routes/app/home/route": _, ...routes } = routeManifest.routes;
    const moved = { ...routeManifest, routes };
    expect(() => buildListing({ routeManifest: moved, chunkModules, gzipOf: () => 0 })).toThrow(/APP_HOME/);
  });

  it("refuses a chunk with no module list", () => {
    expect(() => buildListing({ routeManifest, chunkModules: {}, gzipOf: () => 0 })).toThrow(/no module list/);
  });
});

describe("formatTable", () => {
  it("prints group, chunks, size and limit", () => {
    expect(formatTable(listing(), budget)).toContain("entry");
    expect(formatTable(listing(), budget)).toMatch(/app\s+3\s+150 B\s+300 B/);
  });
});

describe("the app's own budget (budget.json)", () => {
  const real = JSON.parse(readFileSync(new URL("./budget.json", import.meta.url), "utf8"));
  const DATE = "/r/node_modules/.pnpm/d/node_modules/@internationalized/date/dist/private/queries.mjs";

  // Every /app page loads lib/core/format.ts: an import of it there brings 5.7 KB gz into the shell.
  it("keeps @internationalized/date out of the entry and the /app shell (B-1372)", () => {
    for (const [chunk, group] of [
      ["entry.js", "entry"],
      ["app.js", "app"],
    ]) {
      const found = checkBudget(listing({ [chunk]: { gzip: 50, modules: [DATE] } }), real);
      expect(found, chunk).toContainEqual(
        expect.objectContaining({ kind: "forbidden", group, module: DATE, pattern: "@internationalized/date" }),
      );
    }
  });

  // Every /app page loads lib/providers/urls.ts (appUrls): an import of the schema's provider table there
  // (its PROVIDER_TYPES) brings drizzle-orm, drizzle-zod and the care group table (~10 KB gz) into the shell.
  it("keeps drizzle out of the entry and the /app shell", () => {
    for (const module of [
      "/r/node_modules/.pnpm/d/node_modules/drizzle-orm/pg-core/table.js",
      "/r/node_modules/.pnpm/d/node_modules/drizzle-zod/index.mjs",
    ]) {
      const found = checkBudget(listing({ "app.js": { gzip: 50, modules: [module] } }), real);
      expect(found, module).toContainEqual(expect.objectContaining({ kind: "forbidden", group: "app", module }));
    }
  });

  // The group menu's care period loads in its own chunk (GroupMenuPeriod.tsx): a static import of these
  // from the header brings the period and provider queries (~13 KB gz) back into every /app page. One
  // of them is checked as the sample.
  it("keeps the care period queries out of the /app shell", () => {
    const module = "/Users/x/caretook/apps/web/app/lib/care-periods/currentPeriod.sync.ts";
    const found = checkBudget(listing({ "app.js": { gzip: 50, modules: [module] } }), real);
    expect(found).toContainEqual(expect.objectContaining({ kind: "forbidden", group: "app", module }));
  });

  // Every /app page loads the ui index: an export of the combo box from it brings React Aria's ComboBox
  // and ListBox, with their strings in every language, into the shell (B-2915).
  it("keeps the combo box out of the /app shell", () => {
    const module = "/Users/x/caretook/packages/ui/src/combobox/ComboBox.tsx";
    const found = checkBudget(listing({ "app.js": { gzip: 50, modules: [module] } }), real);
    expect(found).toContainEqual(expect.objectContaining({ kind: "forbidden", group: "app", module }));
  });

  // The frame reads the user's groups from lib/care-groups/myGroups.sync.ts: an import of timeline.sync.ts
  // there brings the timeline's queries and the device schema (~25 KB gz) back into every /app page.
  it("keeps the timeline's queries and the device schema out of the /app shell", () => {
    for (const path of ["timeline/timeline.sync.ts", "sync/schema.ts"]) {
      const module = `/Users/x/caretook/apps/web/app/lib/${path}`;
      const found = checkBudget(listing({ "app.js": { gzip: 50, modules: [module] } }), real);
      expect(found, path).toContainEqual(expect.objectContaining({ kind: "forbidden", group: "app", module }));
    }
  });

  // Neither the /app shell nor the group layout holds /app's own page, so an import of these from it
  // passes both of their lists.
  it("keeps the timeline's queries, the device schema and drizzle out of /app's own page (B-5524)", () => {
    for (const module of [
      "/Users/x/caretook/apps/web/app/lib/timeline/timeline.sync.ts",
      "/Users/x/caretook/apps/web/app/lib/sync/schema.ts",
      "/r/node_modules/.pnpm/d/node_modules/drizzle-orm/pg-core/table.js",
      "/r/node_modules/.pnpm/d/node_modules/drizzle-zod/index.mjs",
    ]) {
      const l = { groups: { "app-home": ["home.js"] }, chunks: { "home.js": { gzip: 50, modules: [module] } } };
      expect(checkBudget(l, real), module).toContainEqual(
        expect.objectContaining({ kind: "forbidden", group: "app-home", module }),
      );
    }
  });

  // Only the demo build renders the start page on /: a static import of it from the home route (not a
  // branch the build folds away) brings it and the account card into the real site's home page.
  it("keeps the demo's start page out of the home page, not out of sign-in", () => {
    const module = "/Users/x/caretook/apps/web/app/routes/account/AuthCard.tsx";
    const at = (group) => ({
      groups: { [group]: ["route.js"] },
      chunks: { "route.js": { gzip: 50, modules: [module] } },
    });
    expect(checkBudget(at("home"), real)).toContainEqual(
      expect.objectContaining({ kind: "forbidden", group: "home", module }),
    );
    expect(checkBudget(at("sign-in"), real)).toEqual([]);
  });

  it("keeps the icons only later pages show out of the /app shell", () => {
    const chunk = "assets/icons-pages-C02J4h90.js";
    const found = checkBudget({ groups: { app: [chunk] }, chunks: { [chunk]: { gzip: 50, modules: [] } } }, real);
    expect(found).toContainEqual({ kind: "keepOut", group: "app", chunk });
  });
});

describe("stableGzip", () => {
  it("gives a chunk one size whatever its imports' hashes, and another when its code changes", () => {
    const chunk = (a, b, more = "") => `import{a}from"./react-${a}.js";import{b}from"./text-${b}.js";a(b);${more}`;
    expect(stableGzip(chunk("q3z5VTvw", "CvLNsJAL"))).toBe(stableGzip(chunk("aaaaaaaa", "D-x_9aZ0")));
    expect(stableGzip(chunk("q3z5VTvw", "CvLNsJAL", "b(a)+a.length"))).toBeGreaterThan(stableGzip(chunk("q3z5VTvw", "CvLNsJAL")));
  });
});
