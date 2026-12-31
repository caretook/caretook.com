import { describe, expect, it } from "vitest";

import { featureSections, content } from "../features/content";
import { contentEs } from "../features/content.es";
import { homeContent } from "../home/content";
import { SCREENSHOT_MANIFEST, SCREENSHOT_ORIGIN } from "./screenshotManifest";
import {
  SCREENSHOT_FRAMES,
  screenshotFiles,
  screenshotSize,
  screenshotSources,
  SCREENSHOTS,
  type ScreenshotEntry,
  type ScreenshotFrame,
  type ScreenshotName,
  type ScreenshotRef,
} from "./screenshots";

// Every screenshot a content module shows, with where it's used.
const used: [string, ScreenshotRef][] = [
  ...homeContent.tour.views.map((v) => [`home tour #${v.id}`, v.image] as [string, ScreenshotRef]),
  ...featureSections.flatMap((s) =>
    s.image ? [[`features #${s.id}`, s.image] as [string, ScreenshotRef]] : [],
  ),
];

describe("screenshots", () => {
  it("every picture a page uses is uploaded in English and Spanish, both themes at 420 and 840, on the manifest's host", () => {
    expect(SCREENSHOT_ORIGIN).toMatch(/^https:\/\//);
    const faults = new Set<string>();
    for (const [where, ref] of used) {
      const shot: ScreenshotEntry = SCREENSHOTS[ref.name];
      if (shot.standIn) faults.add(`${where}: ${ref.name} is a stand-in`);
      for (const [lang, tag] of [
        ["en", ""],
        ["es", "-es"],
      ] as const) {
        const urls = SCREENSHOT_MANIFEST[ref.name]?.[lang];
        if (!urls) faults.add(`${where}: no ${ref.name} in ${lang}`);
        for (const theme of ["light", "dark"] as const) {
          for (const width of [420, 840] as const) {
            const url = urls?.[theme][width];
            const stored = new RegExp(`/${ref.name}-${theme}-${width}${tag}-[0-9a-f]{8}\\.webp$`);
            if (urls && !(url && stored.test(url)))
              faults.add(`${where}: ${ref.name} in ${lang} isn't uploaded`);
          }
        }
      }
    }
    // A preview's path is on no host, whether or not a page uses the picture.
    for (const url of screenshotFiles())
      if (!url.startsWith(`${SCREENSHOT_ORIGIN}/`))
        faults.add(`not on the host: ${url.replace(/-(light|dark)-.*/, "")}`);
    expect([...faults]).toEqual([]);
  });

  it("gives each theme a srcset of both widths, and the light 420 as the plain src", () => {
    const [, ref] = used[0] ?? [];
    const urls = ref && SCREENSHOT_MANIFEST[ref.name]?.en;
    if (!ref || !urls) throw new Error("no picture in use");
    expect(screenshotSources(ref.name)).toEqual({
      light: `${urls.light[420]} 420w, ${urls.light[840]} 840w`,
      dark: `${urls.dark[420]} 420w, ${urls.dark[840]} 840w`,
      src: urls.light[420],
    });
  });

  it("gives a language its own set when the manifest has one, else English's", () => {
    const set = (tag: string) => {
      const theme = (t: string) => ({
        "420": `https://x/${tag}-${t}-420.webp`,
        "840": `https://x/${tag}-${t}-840.webp`,
      });
      return { light: theme("light"), dark: theme("dark") };
    };
    const both = { "timeline-rows": { en: set("en"), es: set("es") } };
    const englishOnly = { "timeline-rows": { en: set("en") } };
    expect(screenshotSources("timeline-rows", "es", both).src).toBe("https://x/es-light-420.webp");
    expect(screenshotSources("timeline-rows", "en", both).src).toBe("https://x/en-light-420.webp");
    expect(screenshotSources("timeline-rows", "es", englishOnly).src).toBe("https://x/en-light-420.webp");
    expect(() => screenshotSources("timeline-rows", "es", {})).toThrow();
  });

  it("content names only known screens, each with descriptive alt text", () => {
    expect(used.length).toBeGreaterThan(0);
    for (const [where, ref] of used) {
      expect(SCREENSHOTS, where).toHaveProperty(ref.name);
      expect(ref.alt.length, where).toBeGreaterThanOrEqual(40);
      expect(ref.alt, where).not.toMatch(/^(screenshot|image|picture) of/i);
    }
  });

  it("sizes every picture by its frame kind's size in the frames list, each kind with a picture", () => {
    // Group the pictures by the frame kind their entry names (a phone when it names none).
    const byKind = new Map<ScreenshotFrame, ScreenshotName[]>();
    for (const name of Object.keys(SCREENSHOTS) as ScreenshotName[]) {
      const shot: ScreenshotEntry = SCREENSHOTS[name];
      const kind = shot.frame ?? "phone";
      byKind.set(kind, [...(byKind.get(kind) ?? []), name]);
    }
    for (const kind of Object.keys(SCREENSHOT_FRAMES) as ScreenshotFrame[]) {
      const names = byKind.get(kind) ?? [];
      expect(names, `no ${kind} picture, so its sizes go untested`).not.toHaveLength(0);
      for (const name of names) expect(screenshotSize(name), name).toEqual(SCREENSHOT_FRAMES[kind]);
    }
    // Distinct sizes, so a picture sized by the wrong kind fails above.
    const sizes = Object.values(SCREENSHOT_FRAMES).map((f) => `${f.width}x${f.height}`);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it("the Spanish Features page shows the English page's pictures", () => {
    const sections = (c: {
      groups: { sections: { id: string; image?: { name: string; alt: string } }[] }[];
    }) => new Map(c.groups.flatMap((g) => g.sections).map((s) => [s.id, s.image]));
    const en = sections(content);
    const es = sections(contentEs);
    for (const [id, image] of en) {
      const spanish = es.get(id);
      expect(spanish?.name, id).toBe(image?.name);
      if (spanish) {
        expect(spanish.alt.length, id).toBeGreaterThanOrEqual(40);
        expect(spanish.alt, id).not.toBe(image?.alt);
      }
    }
  });
});
