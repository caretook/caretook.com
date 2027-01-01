import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  barrelIcons,
  chunkCycle,
  clientChunks,
  helperGroups,
  iconGroup,
  iconOf,
  labelGroup,
  lucideNamesIn,
  pageKinds,
  routeKind,
  isEntryHelper,
  ROOT_HELPERS,
} from "./chunks.mjs";

const LUCIDE = "/r/node_modules/.pnpm/l/node_modules/lucide-react/dist/esm";
const icon = (name) => `${LUCIDE}/icons/${name}.mjs`;
const app = (path) => `/r/apps/web/app/${path}`;
const route = (path) => `${app(path)}?__react-router-build-client-route`;

// A module graph: id → { importers, dynamicImporters }.
const graph = (edges) => (id) => ({ importers: [], dynamicImporters: [], importedIds: [], ...edges[id] });

describe("chunkCycle", () => {
  it("names the ring, and none where chunks only share", () => {
    expect(chunkCycle({ a: ["b", "c"], b: ["c"], c: [] })).toEqual([]);
    expect(chunkCycle({ entry: ["a"], a: ["b"], b: ["c"], c: ["a"] })).toEqual(["a", "b", "c"]);
  });
});

describe("routeKind", () => {
  it("counts /app, admin, dev, invite and join as the app", () => {
    for (const path of [
      "routes/app/groups/timeline/route.tsx",
      "routes/admin/index/route.tsx",
      "routes/dev/ui/route.tsx",
      "routes/account/invite/route.tsx",
      "routes/account/join/route.tsx",
      "routes/app/home/route",
    ])
      expect(routeKind(app(path)), path).toBe("app");
  });

  it("tells marketing from the other public pages", () => {
    expect(routeKind(route("routes/marketing/home/route.tsx"))).toBe("marketing");
    expect(routeKind("routes/marketing/faq/route")).toBe("marketing");
    for (const path of ["routes/sign-in.tsx", "routes/account/reset-password/route.tsx", "root.tsx", "entry.client.tsx"])
      expect(routeKind(app(path)), path).toBe("public");
  });
});

describe("lucide imports", () => {
  it("reads a module's named imports, not its type imports", () => {
    const code = `import { Pill, X as Close,\n  type LucideIcon } from "lucide-react";\nimport type { IconNode } from 'lucide-react';`;
    expect(lucideNamesIn(code)).toEqual(["Pill", "X"]);
  });

  it("maps the barrel's every export name to its icon file", () => {
    const icons = barrelIcons(
      `export { default as LucidePill, default as Pill, default as PillIcon } from './icons/pill.mjs';\n` +
        `export { default as Fingerprint, default as FingerprintPattern } from './icons/fingerprint-pattern.mjs';`,
    );
    expect(icons.get("Pill")).toBe("pill");
    expect(icons.get("PillIcon")).toBe("pill");
    expect(icons.get("Fingerprint")).toBe("fingerprint-pattern");
  });

  it("knows an icon module from lucide's own code", () => {
    expect(iconOf(icon("map-pin"))).toBe("map-pin");
    expect(iconOf(`${LUCIDE}/icons/index.mjs`)).toBeNull();
    expect(iconOf(`${LUCIDE}/createLucideIcon.mjs`)).toBeNull();
  });
});

describe("pageKinds", () => {
  it("follows static importers up to the route modules", () => {
    const get = graph({
      [app("components/ui/Sheet.tsx")]: {
        importers: [route("routes/sign-in.tsx"), app("components/entry/EntryForm.tsx")],
      },
      [app("components/entry/EntryForm.tsx")]: { importers: [route("routes/app/groups/timeline/route.tsx")] },
    });
    expect([...pageKinds(app("components/ui/Sheet.tsx"), get)].sort()).toEqual(["app", "public"]);
    expect([...pageKinds(app("components/entry/EntryForm.tsx"), get)]).toEqual(["app"]);
  });

  it("follows a lazily loaded component to whoever loads it", () => {
    const get = graph({
      [app("components/visitPrep/VisitPrepSheet.tsx")]: {
        dynamicImporters: [route("routes/app/groups/provider/route.tsx")],
      },
    });
    expect([...pageKinds(app("components/visitPrep/VisitPrepSheet.tsx"), get)]).toEqual(["app"]);
  });

  it("survives an import cycle", () => {
    const a = app("lib/a.ts");
    const b = app("lib/b.ts");
    const get = graph({ [a]: { importers: [b] }, [b]: { importers: [a, route("routes/sign-in.tsx")] } });
    expect([...pageKinds(a, get)]).toEqual(["public"]);
  });
});

describe("iconGroup", () => {
  const get = graph({
    [app("routes/marketing/sections/Sections.tsx")]: { importers: [route("routes/marketing/home/route.tsx")] },
  });

  it("puts an icon the first /app load reaches in `icons`", () => {
    const settings = route("routes/app/settings/display/route.tsx");
    expect(iconGroup([settings, route("routes/app/groups/timeline/route.tsx")], get)).toBe("icons");
    // The frame's lazy parts load with it.
    expect(iconGroup([app("routes/app/layout/GroupMenuPeriod.tsx")], get)).toBe("icons");
  });

  it("puts an icon only the app's other pages reach in `icons-pages`", () => {
    expect(iconGroup([route("routes/app/settings/display/route.tsx")], get)).toBe("icons-pages");
    // Imported by nothing the build kept: nobody public loads it.
    expect(iconGroup([], get)).toBe("icons-pages");
  });

  it("keeps the public pages' icons out of `icons`", () => {
    const marketing = app("routes/marketing/sections/Sections.tsx");
    expect(iconGroup([marketing, route("routes/app/home/route.tsx")], get)).toBe("icons-marketing");
    expect(iconGroup([marketing, route("routes/sign-in.tsx")], get)).toBe("icons-public");
  });
});

// The groups as Rolldown runs them: the plugin sees the modules' code, then each
// group's `name` decides, highest priority first.
describe("clientChunks (B-966)", () => {
  const timeline = route("routes/app/groups/timeline/route.tsx");
  const signIn = route("routes/sign-in.tsx");
  const home = route("routes/marketing/home/route.tsx");
  const barrel = `${LUCIDE}/lucide-react.mjs`;
  const ctx = { getModuleInfo: graph({}) };

  function groupsOf(modules) {
    const {
      plugins: [plugin],
      codeSplitting,
    } = clientChunks();
    plugin.transform(
      ["pill", "clock", "x", "bot"]
        .map((n) => `export { default as ${n[0].toUpperCase()}${n.slice(1)} } from './icons/${n}.mjs';`)
        .join("\n"),
      barrel,
    );
    for (const [id, code] of Object.entries(modules)) plugin.transform(code, id);
    const groups = [...codeSplitting.groups].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    return (id) => {
      for (const g of groups) {
        const matches = g.test instanceof RegExp ? g.test.test(id) : true;
        const name = typeof g.name === "function" ? g.name(id, ctx) : g.name;
        if (matches && name) return name;
      }
      return null;
    };
  }

  const groupOf = groupsOf({
    [timeline]: `import { Pill, Clock, X } from "lucide-react";`,
    [signIn]: `import { X } from "lucide-react";`,
    [home]: `import { Bot, X } from "lucide-react";`,
  });

  it("puts the /app icons in one shared chunk no public page loads", () => {
    expect(groupOf(icon("pill"))).toBe("icons");
    expect(groupOf(icon("clock"))).toBe("icons");
  });

  it("gives the public pages their own icons, and lucide's code with them", () => {
    expect(groupOf(icon("x"))).toBe("icons-public");
    expect(groupOf(icon("bot"))).toBe("icons-marketing");
    expect(groupOf(`${LUCIDE}/createLucideIcon.mjs`)).toBe("icons-public");
    // `icons-public` first: a group takes its modules' dependencies.
    const order = clientChunks()
      .codeSplitting.groups.toSorted((a, b) => b.priority - a.priority)
      .map((g) => g.debugName ?? g.name);
    const before = (first, second) => {
      expect(order).toEqual(expect.arrayContaining([first, second]));
      expect(order.indexOf(first)).toBeLessThan(order.indexOf(second));
    };
    before("react", "icons-public");
    before("icons-public", "icons-marketing");
    before("icons-marketing", "icons");
    // A helper group would take the text and the labels into its own chunk.
    for (const helpers of ["entry-helpers", "app-helpers", "group-helpers", "landing-helpers"])
      for (const text of ["router", "i18n", "root-helpers", "labels", "labels-pages"]) before(text, helpers);
  });

  it("groups what the root route loads, and only that: not the barrels' other modules", () => {
    for (const path of ROOT_HELPERS) {
      // A module that moved would be a file of its own again, quietly.
      expect(existsSync(new URL(`../../${path}`, import.meta.url)), path).toBe(true);
      expect(groupOf(`/r/${path}`), path).toBe("root-helpers");
    }
    expect(groupOf("/r/packages/ui/src/Button.tsx")).toBeNull();
    expect(groupOf(app("components/brand/Logo.tsx"))).toBeNull();
    const router = "/r/node_modules/.pnpm/r/node_modules/react-router/dist/production/lib";
    expect(groupOf(`${router}/dom/lib.js`)).toBe("root-helpers");
    // The entry loads these, so they stay out of what only the root needs.
    expect(groupOf(`${router}/dom/ssr/components.js`)).toBe("router");
    expect(groupOf(`${router}/hooks.js`)).toBe("router");
    const i18n = "/r/node_modules/.pnpm/r/node_modules/react-i18next/dist/es";
    expect(groupOf(`${i18n}/context.js`)).toBe("i18n");
    expect(groupOf(`${i18n}/useTranslation.js`)).toBe("root-helpers");
    // It comes with RichText, which few pages load.
    expect(groupOf(`${i18n}/TransWithoutContext.js`)).toBeNull();
  });

  it("leaves everything else to the automatic split", () => {
    expect(groupOf(app("components/ui/Sheet.tsx"))).toBeNull();
    expect(groupOf("/r/node_modules/.pnpm/r/node_modules/react/index.js")).toBe("react");
  });
});

// The first /app load's small helpers (B-965), on a module graph: id →
// { importers, importedIds }. Route modules and anything a helper would drag
// in (rrule, yjs) are left to the automatic split.
describe("helper groups (B-965)", () => {
  const entry = app("entry.client.tsx");
  const root = route("root.tsx");
  const appLayout = route("routes/app/layout/route.tsx");
  const timeline = route("routes/app/groups/timeline/route.tsx");
  const medications = route("routes/app/groups/medications/route.tsx");
  const signIn = route("routes/sign-in.tsx");
  const pkg = (name) => `/r/node_modules/.pnpm/p/node_modules/${name}/index.js`;
  const format = app("lib/core/format.ts");
  const sections = app("lib/app-shell/groupSections.ts");
  const dayLabel = "/r/packages/data/src/domain/core/dayLabel.ts";
  const sheet = app("routes/app/groups/timeline/sheet.ts");
  const noteStart = app("lib/live-notes/noteStart.ts");
  const series = app("lib/appointments/series.ts");
  const [a, b] = [app("lib/timeline/a.ts"), app("lib/timeline/b.ts")];
  const [c, d] = [app("lib/timeline/c.ts"), app("lib/timeline/d.ts")];
  const get = graph({
    [format]: { importers: [root, entry] },
    [sections]: { importers: [appLayout], importedIds: [format] },
    [dayLabel]: { importers: [timeline, medications], importedIds: [sections] },
    [sheet]: { importers: [timeline], importedIds: [dayLabel] },
    [noteStart]: { importers: [timeline], importedIds: [pkg("yjs")] },
    [pkg("yjs")]: { importers: [noteStart] },
    [series]: { importers: [timeline], importedIds: [pkg("rrule")] },
    [pkg("rrule")]: { importers: [series] },
    [app("lib/medications/dose.ts")]: { importers: [medications] },
    [app("lib/auth/sessionEpoch.ts")]: { importers: [appLayout, signIn] },
    // A cycle with yjs behind it, and one without.
    [a]: { importers: [timeline, b], importedIds: [b] },
    [b]: { importers: [a], importedIds: [a, noteStart] },
    [c]: { importers: [timeline, d], importedIds: [d] },
    [d]: { importers: [c], importedIds: [c, format] },
    [`${timeline.split("?")[0]}?route-chunk=clientLoader`]: { importers: [], importedIds: [sheet] },
  });

  it("puts a helper only the group layout reaches in `group-helpers`, off /app's own pages (B-3825)", () => {
    const groupLayout = route("routes/app/groups/layout/route.tsx");
    const jot = app("components/quick-entry/nodesIn.tsx");
    const both = app("lib/app-shell/setupWindow.ts");
    const shapes = graph({
      [jot]: { importers: [groupLayout, timeline] },
      [both]: { importers: [groupLayout, appLayout] },
    });
    expect(helperGroups()(jot, shapes)).toBe("group-helpers");
    expect(helperGroups()(both, shapes)).toBe("app-helpers");
  });

  it("puts the shell's helpers in `app-helpers` and the landing's in `landing-helpers`", () => {
    const helperOf = helperGroups();
    expect(helperOf(sections, get)).toBe("app-helpers");
    expect(helperOf(dayLabel, get)).toBe("landing-helpers");
    expect(helperOf(sheet, get)).toBe("landing-helpers");
    expect(helperOf(c, get)).toBe("landing-helpers");
    expect(helperOf(d, get)).toBe("landing-helpers");
  });

  it("leaves out route modules, startup code, public pages' helpers and other pages' helpers", () => {
    const helperOf = helperGroups();
    for (const id of [timeline, appLayout, root, `${timeline.split("?")[0]}?route-chunk=clientLoader`])
      expect(helperOf(id, get), id).toBeNull();
    expect(helperOf(format, get)).toBeNull();
    expect(helperOf(app("lib/auth/sessionEpoch.ts"), get)).toBeNull();
    expect(helperOf(app("lib/medications/dose.ts"), get)).toBeNull();
  });

  it("keeps rrule and yjs out: neither they nor a helper that imports them joins", () => {
    const helperOf = helperGroups();
    for (const id of [pkg("yjs"), pkg("rrule"), noteStart, series, a, b]) expect(helperOf(id, get), id).toBeNull();
    // Asked in the other order, the cycle's answer is the same.
    const fresh = helperGroups();
    expect(fresh(b, get)).toBeNull();
    expect(fresh(a, get)).toBeNull();
  });

  it("keeps text out, and what brings it: the English namespaces, RichText, entryDisplay and specialties", () => {
    const groupLayout = route("routes/app/groups/layout/route.tsx");
    for (const id of [
      "/r/packages/data/src/i18n/en/medicationText.ts",
      "/r/packages/data/src/i18n/en/shell/frame.ts",
      "/r/packages/data/src/i18n/words.ts",
      app("lib/i18n/RichText.tsx"),
      app("lib/timeline/entryDisplay.ts"),
      app("lib/providers/specialties.ts"),
    ]) {
      for (const importer of [groupLayout, timeline])
        expect(helperGroups()(id, graph({ [id]: { importers: [importer] } })), id).toBeNull();
    }
    // Their neighbours still join.
    const kept = app("lib/i18n/useFormat.ts");
    expect(helperGroups()(kept, graph({ [kept]: { importers: [groupLayout] } }))).toBe("group-helpers");
  });

  it("skips the groups' dependencies, and sets the entry signatures that needs", () => {
    const { plugins, codeSplitting } = clientChunks();
    const helpers = codeSplitting.groups.filter((g) => /^(app|group|landing)-helpers$/.test(g.debugName));
    expect(helpers.map((g) => g.includeDependenciesRecursively)).toEqual([false, false, false]);
    const ctx = { getModuleInfo: get };
    expect(helpers.map((g) => g.name(sections, ctx))).toEqual(["app-helpers", null, null]);
    expect(helpers.map((g) => g.name(series, ctx))).toEqual([null, null, null]);
    const signatures = plugins.find((p) => p.name === "caretook:entry-signatures");
    expect(signatures.options({ input: "x", preserveEntrySignatures: "exports-only" })).toEqual({
      input: "x",
      preserveEntrySignatures: "allow-extension",
    });
  });
});

describe("the label maps", () => {
  const labels = (name) => `/r/packages/data/src/i18n/en/labels/${name}.ts`;

  it("share two chunks: the /app layout's areas, and the rest", () => {
    expect(labelGroup(labels("vitals"))).toBe("labels");
    expect(labelGroup(labels("search"))).toBe("labels-pages");
    expect(labelGroup(labels("index"))).toBeNull();
    const groups = clientChunks().codeSplitting.groups.filter((g) => g.debugName?.startsWith("labels"));
    expect(groups.map((g) => g.name(labels("search"), {}))).toEqual([null, "labels-pages"]);
  });

  it("keep no helper out of its group: they import nothing, so no cycle runs through them", () => {
    const display = app("lib/timeline/kindDisplay.ts");
    const get = graph({
      [display]: { importers: [route("routes/app/groups/timeline/route.tsx")], importedIds: [labels("timeline")] },
    });
    expect(helperGroups()(display, get)).toBe("landing-helpers");
  });
});

describe("isEntryHelper", () => {
  const entry = app("entry.client.tsx");
  const root = app("root.tsx");
  const react = "/r/node_modules/.pnpm/r/node_modules/react/index.js";
  const i18next = "/r/node_modules/.pnpm/i/node_modules/i18next/dist/esm/i18next.js";
  const [stale, theme, support, text, words, day] = [
    "lib/app-shell/staleChunk.ts",
    "lib/app-shell/theme.ts",
    "components/support/SupportHelp.tsx",
    "lib/i18n/text.ts",
    "lib/i18n/language.ts",
    "lib/core/day.ts",
  ].map(app);
  const get = graph({
    [stale]: { importers: [entry, root], importedIds: [theme, react] },
    [theme]: { importers: [support, stale] },
    [support]: { importers: [root], importedIds: [theme, react] },
    [text]: { importers: [words], importedIds: [i18next] },
    [words]: { importers: [entry], importedIds: [text] },
    [day]: { importers: [route("routes/app/groups/timeline/route.tsx")] },
    [root]: { importers: [route("root.tsx")], importedIds: [support, stale] },
  });

  it("joins what the entry loads, not what only the root route does", () => {
    expect(isEntryHelper(stale, get)).toBe(true);
    expect(isEntryHelper(theme, get)).toBe(true);
    expect(isEntryHelper(support, get)).toBe(false);
  });

  it("leaves out a module that brings a package along, however far down: the chunks could import each other", () => {
    expect(isEntryHelper(text, get)).toBe(false);
    expect(isEntryHelper(words, get)).toBe(false);
  });

  it("leaves out what a page brings, and the entry and root themselves", () => {
    for (const id of [day, entry, root, react]) expect(isEntryHelper(id, get), id).toBe(false);
  });
});
