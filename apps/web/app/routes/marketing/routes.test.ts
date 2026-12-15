import { describe, expect, it } from "vitest";

import { marketingRoutes } from "./routes";
import { MARKETING_PAGES, pageLanguages, pagePath } from "./site/pages";

const pages = marketingRoutes[0]?.children ?? [];

describe("the marketing routes", () => {
  it("give exactly the pages with Spanish an /es/ route, on the page's own module, under an es/ id", () => {
    const spanish = MARKETING_PAGES.filter((p) => pageLanguages(p.id).includes("es"));
    expect(spanish.length).toBeGreaterThan(0);
    const routes = pages.filter((r) => r.id?.startsWith("es/"));
    expect(routes.map((r) => `/${r.path}`).sort()).toEqual(spanish.map((p) => pagePath(p.id, "es")).sort());
    for (const page of spanish) {
      const english = pages.find((r) => (page.path === "/" ? r.index : r.path === page.path.slice(1)));
      expect(routes.find((r) => r.id === `es/${page.id}`)?.file).toBe(english?.file);
    }
  });
});
