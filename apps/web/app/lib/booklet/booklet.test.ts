import type { BookletPage } from "./booklet";

import { describe, expect, it } from "vitest";
import { appUrls } from "../app-shell/appUrls";
import { bookletSelection, collectPages, pagesParam } from "./booklet";

const G = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";

const page = (id: string, order: number, visible: BookletPage<null>["visible"] = () => true) => ({
  page: {
    id,
    order,
    title: id,
    purpose: `The ${id} page.`,
    marks: null,
    orientation: "portrait",
    visible,
    load: () => Promise.resolve(null),
    Sheet: () => null,
  } satisfies BookletPage<null>,
});

const writersOnly = (role: string | null) => role === "owner" || role === "caretaker";

const modules = {
  "./pages/providers.tsx": page("providers", 50),
  "./pages/front.tsx": page("front", 10),
  "./pages/emergency.tsx": page("emergency", 40, writersOnly),
  "./pages/medications.tsx": page("medications", 20),
};

const ids = (selection: { page: { id: string }; selected: boolean }[]) =>
  selection.map(({ page, selected }) => `${page.id}${selected ? "+" : "-"}`);

describe("collectPages", () => {
  it("sorts the pages by order", () => {
    expect(collectPages(modules).map((p) => p.id)).toEqual([
      "front",
      "medications",
      "emergency",
      "providers",
    ]);
  });

  it("throws on two pages with the same id", () => {
    expect(() => collectPages({ ...modules, "./pages/front2.tsx": page("front", 15) })).toThrow(/id "front"/);
  });

  it("throws on two pages with the same order", () => {
    expect(() => collectPages({ ...modules, "./pages/cover.tsx": page("cover", 10) })).toThrow(/order 10/);
  });

  it("throws on a module without a page", () => {
    expect(() => collectPages({ ...modules, "./pages/stray.tsx": {} })).toThrow(/stray\.tsx/);
  });
});

describe("bookletSelection", () => {
  const pages = collectPages(modules);

  it("ticks every visible page with no ?pages=", () => {
    expect(ids(bookletSelection(pages, "owner", null))).toEqual([
      "front+",
      "medications+",
      "emergency+",
      "providers+",
    ]);
  });

  it("ticks only the named page", () => {
    expect(ids(bookletSelection(pages, "owner", "front"))).toEqual([
      "front+",
      "medications-",
      "emergency-",
      "providers-",
    ]);
  });

  it("ignores an unknown id", () => {
    expect(ids(bookletSelection(pages, "owner", "bogus,providers"))).toEqual([
      "front-",
      "medications-",
      "emergency-",
      "providers+",
    ]);
  });

  it("ticks none with an empty ?pages=", () => {
    expect(bookletSelection(pages, "owner", "").every((s) => !s.selected)).toBe(true);
  });

  it("leaves out a page the role doesn't get, even when named", () => {
    expect(ids(bookletSelection(pages, "viewer", "front,emergency"))).toEqual([
      "front+",
      "medications-",
      "providers-",
    ]);
    expect(ids(bookletSelection(pages, null, null))).toEqual(["front+", "medications+", "providers+"]);
  });
});

describe("the booklet's url", () => {
  it("carries the ticked pages", () => {
    expect(appUrls.booklet(G)).toBe(`/app/groups/${G}/booklet`);
    expect(appUrls.booklet(G, ["front", "medications"])).toBe(
      `/app/groups/${G}/booklet?pages=front,medications`,
    );
    expect(appUrls.booklet(G, [])).toBe(`/app/groups/${G}/booklet?pages=`);
  });

  it("round-trips pagesParam through bookletSelection", () => {
    const pages = collectPages(modules);
    for (const picked of [
      [],
      ["front"],
      ["medications", "providers"],
      ["front", "medications", "emergency", "providers"],
    ]) {
      const selected = bookletSelection(pages, "owner", pagesParam(picked))
        .filter((s) => s.selected)
        .map((s) => s.page.id);
      expect(selected.sort()).toEqual([...picked].sort());
    }
    const url = new URL(appUrls.booklet(G, ["front", "medications"]), "https://example.test");
    const fromUrl = bookletSelection(pages, "owner", url.searchParams.get("pages"));
    expect(fromUrl.filter((s) => s.selected).map((s) => s.page.id)).toEqual(["front", "medications"]);
  });
});
