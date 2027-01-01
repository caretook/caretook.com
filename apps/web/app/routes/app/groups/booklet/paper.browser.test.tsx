import { VITAL_TYPES } from "@caretook/data/schema";
import { fx, sheetChoice, TEST_GROUP, TEST_USER, todo } from "../../../../../test/fixtures";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { commands, page as screen, userEvent } from "vitest/browser";
import type { PaperGroup } from "./paperWorld";
import * as Y from "yjs";
import { encodeNoteDoc, NOTE_FRAGMENT, NOTE_PHOTO_NODE } from "@caretook/data/domain";
import * as medicationList from "../medications/print/route";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "../profile/documentsWorld";
import "~/app.css";
import * as booklet from "./route";
import { applyLanguage } from "~/lib/i18n/language";
import { BOOKLET_PAGES } from "./pages";
import { fromNow, paperWorld } from "./paperWorld";
import { renderWithDevice } from "../../../../../test/device";
import { page as logPage } from "./pages/asNeededLog";
import { page as timelinePage } from "./pages/timeline";
import { page as todosPage } from "./pages/todos";
import { page as visitNotesPage } from "./pages/visitNotes";
import { page as weeklyPage } from "./pages/weekly";

// The booklet on real paper: printed to a PDF by Chromium, then what a page
// prints measured against its sheet. Every page is landscape, half an inch of
// margin round it, turned so the PDF's pages are all upright (a landscape page
// sent to upright paper lost its right columns: B-3854).

// Printing takes seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

/** As Safari prints, the paper turned by the person or the iPhone app: the named pages like any other. */
const SAFARI = "[data-booklet-page] { page: auto !important; } @page { size: landscape; }";

/** Paper in points, and the half inch a printer can hold (a hair less, for rounding). */
const PAPER = { Letter: { width: 612, height: 792 }, A4: { width: 595, height: 842 } } as const;
const FORMATS = ["Letter", "A4"] as const;
const MARGIN = 35.5;

/** The narrowest landscape sheet's width inside its margins (Letter), in CSS pixels. */
const ROOM = 960;

const openWorld = async (
  size: PaperGroup,
  pages?: readonly string[],
  over?: Parameters<typeof paperWorld>[1],
  extra: ReturnType<typeof paperWorld> = [],
) => {
  const ticks = pages ? `?pages=${pages.join(",")}` : "";
  const device = await renderWithDevice({
    route: ROUTE,
    url: `/app/groups/${TEST_GROUP.id}/booklet${ticks}`,
    role: "owner",
    bareDevice: true,
    fixtures: [...paperWorld(size, over), ...extra],
  });
  await expect
    .poll(() => document.querySelectorAll("main [data-booklet-page]").length)
    .toBe(pages?.length ?? BOOKLET_PAGES.length);
  return device;
};

afterEach(async () => {
  await applyLanguage("en");
  await commands.media(null);
});

/** The app's own typeface, which a page of its own can't reach by its address: each file by the address in the styles. */
const fonts = new Map<string, string>();
const FONT_URL = /url\(["']?([^"')]+\.woff2[^"')]*)["']?\)/g;
const styles = () => [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
beforeAll(async () => {
  for (const [, url = ""] of styles().matchAll(FONT_URL)) {
    const file = new Uint8Array(await (await fetch(url)).arrayBuffer());
    fonts.set(
      url,
      `data:font/woff2;base64,${btoa(Array.from(file, (byte) => String.fromCharCode(byte)).join(""))}`,
    );
  }
  // In another, the lines break elsewhere.
  expect(fonts.size).toBeGreaterThan(0);
});

/** The page as HTML of its own, each element `marks` names with a link laid over it, to find it in the PDF. */
const markedHtml = (
  marks: (main: HTMLElement) => Iterable<readonly [string, HTMLElement]>,
  extraCss = "",
) => {
  const live = document.querySelector("main")!;
  const main = live.cloneNode(true) as HTMLElement;
  // A copy outside the document has no computed style: which elements are placed is read from the page's own.
  const own = [...live.querySelectorAll("*")];
  const placed = new Set(
    [...main.querySelectorAll("*")].filter((_, i) => getComputedStyle(own[i]!).position !== "static"),
  );
  for (const [name, el] of marks(main)) {
    const link = document.createElement("a");
    link.href = `https://print.test/${name}`;
    link.textContent = "x";
    link.style.cssText = "position:absolute;inset:0";
    if (!placed.has(el)) el.style.position = "relative";
    el.append(link);
  }
  const css = styles().replace(FONT_URL, (_, url: string) => `url("${fonts.get(url)}")`);
  const root = document.documentElement.style.cssText.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<!doctype html><html lang="en" style="${root}"><head><style>${css}\n${extraCss}</style></head><body>${main.outerHTML}</body></html>`;
};

/** Every line of a page that must stay whole, by the page: a list's items and a table's cells, the headings. */
const WHOLE = "li, th, td, dt, dd, h1, h2, h3, h4";
function* everyLine(main: HTMLElement): Iterable<readonly [string, HTMLElement]> {
  for (const page of main.querySelectorAll<HTMLElement>("[data-booklet-page]"))
    for (const [i, el] of [...page.querySelectorAll<HTMLElement>(WHOLE)].entries())
      if (!el.querySelector(WHOLE) && !el.matches(".sr-only, .hidden *, [class*='print:hidden'] *"))
        yield [`${page.dataset.bookletPage}-${i}`, el];
}
const NOTHING = () => [];

type Printed = Awaited<ReturnType<typeof commands.printedPages>>;
/** Every mark inside the sheet's margins. */
const expectInside = (pages: Printed) => {
  const out = pages.flatMap((page, i) =>
    Object.entries(page.marks)
      .filter(
        ([, mark]) =>
          Math.min(mark.left, mark.bottom, page.width - mark.right, page.height - mark.top) < MARGIN,
      )
      .map(([name]) => `${name} on sheet ${i + 1}`),
  );
  expect(out).toEqual([]);
};

describe("the booklet on paper", () => {
  test("every page on sheets of one size and one way up, all of it inside the margins, the foot on each", async () => {
    await openWorld("family");
    const html = markedHtml(everyLine);
    const printed = await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)));
    for (const [f, pages] of printed.entries()) {
      const paper = PAPER[FORMATS[f]!];
      for (const [i, page] of pages.entries()) {
        expect(Math.abs(page.width - paper.width)).toBeLessThan(1.5);
        expect(Math.abs(page.height - paper.height)).toBeLessThan(1.5);
        expect(page.text).toContain(`Printed Jun 9, 2027 · ${i + 1} / ${pages.length}`);
      }
      expectInside(pages);
      const found = new Set(
        pages.flatMap((page) => Object.keys(page.marks).map((name) => name.replace(/-\d+$/, ""))),
      );
      expect(found).toEqual(new Set(BOOKLET_PAGES.map((page) => page.id)));
    }
  });

  // Measured on the page, not in a PDF: Chromium shrinks what overflows the paper, so a PDF never shows it cut.
  test("every page fits a landscape sheet's width unshrunk", async () => {
    await openWorld("family");
    await commands.media("print");
    await screen.viewport(ROOM, 900);
    const right = document.querySelector("main")!.getBoundingClientRect().left + ROOM;
    for (const page of document.querySelectorAll<HTMLElement>("[data-booklet-page]"))
      for (const el of page.querySelectorAll<HTMLElement>("*")) {
        if (el.closest("svg, .sr-only") || !el.getClientRects().length) continue;
        expect(
          el.getBoundingClientRect().right,
          `${page.dataset.bookletPage}: ${el.textContent}`,
        ).toBeLessThanOrEqual(right + 0.5);
        // Nor does a cell's own content run past it.
        if (el.matches("th, td"))
          expect(el.scrollWidth, `${page.dataset.bookletPage}: ${el.textContent}`).toBeLessThanOrEqual(
            el.clientWidth + 1,
          );
      }
  });

  // An iPhone prints CSS columns as one: lists that lean on them run to twice the sheets, with lines cut.
  test("no page leans on CSS columns", async () => {
    await openWorld("family");
    await commands.media("print");
    const leaning = [...document.querySelectorAll<HTMLElement>("main [data-booklet-page] *")]
      .filter((el) => getComputedStyle(el).columnCount !== "auto")
      .map((el) => el.closest<HTMLElement>("[data-booklet-page]")?.dataset.bookletPage);
    expect(leaning).toEqual([]);
  });

  // A list in columns: no item cut between two of them or two sheets, no heading left last with its items gone on.
  const COLUMNS = ["front", "routine", "lab-results", "providers", "contacts", "schedule"] as const;
  function* columnLines(main: HTMLElement): Iterable<readonly [string, HTMLElement]> {
    for (const page of main.querySelectorAll<HTMLElement>("[data-booklet-page]")) {
      const id = page.dataset.bookletPage;
      for (const [i, item] of [...page.querySelectorAll<HTMLElement>("li")].entries())
        if (!item.querySelector("li")) yield [`${id}-item-${i}`, item];
      for (const [i, heading] of [...page.querySelectorAll<HTMLElement>("h2, h3, h4")].entries()) {
        const first = heading.parentElement?.querySelector<HTMLElement>("li");
        if (!first || heading.matches(".sr-only")) continue;
        yield [`${id}-head-${i}`, heading];
        // The item's own mark is there already, under its own name: this one says whose first it is.
        yield [`${id}-first-${i}`, first];
      }
    }
  }
  test("long lists run over in columns with every item whole and every heading above its first item", async () => {
    await openWorld("long", COLUMNS);
    const html = markedHtml(columnLines);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      expect(pages.length).toBeGreaterThan(COLUMNS.length);
      const marks = pages.flatMap((page, sheet) =>
        Object.entries(page.marks).map(([name, mark]) => ({ name, sheet, ...mark })),
      );
      expect(marks.filter((mark) => mark.name.includes("-item-") && mark.pieces > 1)).toEqual([]);
      const heads = marks.filter((mark) => mark.name.includes("-head-"));
      expect(heads.length).toBeGreaterThan(0);
      // The pages are turned in the PDF: down the page is its left to right, across it its bottom to top. A heading
      // moved on to the next sheet with its items can leave an empty mark behind, so one good place is enough.
      const over = new Set(
        heads
          .filter((head) => {
            const first = marks.find((mark) => mark.name === head.name.replace("-head-", "-first-"));
            const column = first && first.bottom < head.top && head.bottom < first.top;
            return column && first.sheet === head.sheet && first.left >= head.left;
          })
          .map((head) => head.name),
      );
      expect(over).toEqual(new Set(heads.map((head) => head.name)));
    }
  });

  const steps = (): Record<string, number[]> =>
    Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map((page) => [
        page.dataset.bookletPage ?? "",
        [...page.querySelectorAll<HTMLElement>("[data-type-step]")].map((el) => Number(el.dataset.typeStep)),
      ]),
    );
  // What is counted must hold on paper: a step too large would spend a second sheet.
  test("a small group's pages print larger and still take a sheet each", async () => {
    const pages = ["front", "routine", "emergency", ...COLUMNS.slice(2)];
    await openWorld("short", pages);
    const small = steps();
    for (const id of pages) expect(Math.min(...(small[id] ?? [0])), id).toBeGreaterThan(1);
    const html = markedHtml(NOTHING);
    for (const printed of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format))))
      expect(printed).toHaveLength(pages.length);
  });
  test("a large group's pages print at the smallest size", async () => {
    await openWorld("long", COLUMNS);
    const large = steps();
    for (const id of COLUMNS) expect(large[id], id).toEqual([1]);
  });
  // These count something else than a column's lines: a key, a visit's notes, the pages printed.
  test("the emergency sheet, the as-needed log, the longest visit's notes and a full cover do too", async () => {
    await openWorld("long");
    const large = steps();
    for (const id of ["emergency", logPage.id, "cover"]) expect(large[id], id).toEqual([1]);
    expect(large[visitNotesPage.id]?.[0]).toBe(1);
  });
  // Drawn to a map: a group's size adds sheets, never another size of sheet or type.
  test("the Timeline and to-do sheets measure the same in a small group and a large one", async () => {
    const measure = async (size: PaperGroup) => {
      const device = await openWorld(size, [todosPage.id, timelinePage.id]);
      await commands.media("print");
      await screen.viewport(ROOM, 900);
      const sizeOf = (el: Element) => {
        const { width, height } = el.getBoundingClientRect();
        return [Math.round(width), Math.round(height), getComputedStyle(el).fontSize].join(" ");
      };
      const frames = [...document.querySelectorAll("main [data-sheet-frame]")];
      const words = document.querySelectorAll(
        "main [data-todo-field=title], main [data-sheet-frame] :is(h2, h3)",
      );
      const found = {
        frames: new Set(frames.map(sizeOf)),
        type: new Set([...words].map((el) => getComputedStyle(el).fontSize)),
      };
      await commands.media(null);
      await device.screen.unmount();
      return { count: frames.length, found };
    };
    const small = await measure("short");
    const large = await measure("long");
    expect(large.count).toBeGreaterThan(small.count);
    expect(small.found.type.size).toBeGreaterThan(0);
    expect(large.found).toEqual(small.found);
  });

  test("a large group's every sheet says what it is: a page's title, or that it goes on", async () => {
    await openWorld("long", [...COLUMNS, weeklyPage.id, "emergency", "todos", "medications"]);
    const html = markedHtml((main) => [
      // A sheet drawn to its map has its head's words in places of their own, and no box round them.
      ...[
        ...main.querySelectorAll<HTMLElement>(
          "[data-booklet-header]:not([data-sheet-frame] *), h1, [data-sheet-frame] :is(h2, h3):has([data-booklet-field=title])",
        ),
      ].map((el, i) => [`title-${i}`, el] as const),
      ...[...main.querySelectorAll<HTMLElement>("[data-print-continued]")].map(
        (el, i) => [`continued-${i}`, el] as const,
      ),
    ]);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expect(pages.some((page) => Object.keys(page.marks).some((name) => name.startsWith("continued")))).toBe(
        true,
      );
      for (const [n, page] of pages.entries())
        expect(Object.keys(page.marks), `sheet ${n + 1}: ${page.text.slice(0, 200)}`).not.toEqual([]);
    }
  });

  test("the medication list keeps its size over a second sheet, which has its own headings; no medication is cut", async () => {
    await openWorld("family", ["medications"]);
    expect(steps().medications).toEqual([3]);
    const rows = (main: HTMLElement) => [
      ...[...main.querySelectorAll<HTMLElement>("tr[data-print-medication] th")].map(
        (el, i) => [`row-${i}`, el] as const,
      ),
      ...[...main.querySelectorAll<HTMLElement>("[data-print-sheet-part]")].map(
        (el, i) => [`heads-${i}`, el.querySelector<HTMLElement>("thead th")!] as const,
      ),
      ...[...main.querySelectorAll<HTMLElement>("[data-print-continued]")].map(
        (el, i) => [`continued-${i}`, el] as const,
      ),
    ];
    const html = markedHtml(rows);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      const on = pages.map((page) => Object.keys(page.marks));
      expect(on).toHaveLength(2);
      expect(on[0]).toContain("heads-0");
      expect(on[1]).toEqual(expect.arrayContaining(["heads-1", "continued-0"]));
      expect(on.flat().filter((name) => name.startsWith("row-"))).toHaveLength(16);
      expect(pages.flatMap((page) => Object.values(page.marks)).filter((mark) => mark.pieces > 1)).toEqual(
        [],
      );
    }
  });

  // The list's own page is upright, so its sheets hold another number of rows than the booklet's.
  test("the medication list's own page over a second sheet: headed again, no medication cut", async () => {
    await renderWithDevice({
      route: { path: "/app/groups/:groupId/medications/print", module: medicationList },
      url: `/app/groups/${TEST_GROUP.id}/medications/print`,
      role: "owner",
      bareDevice: true,
      fixtures: paperWorld("long", { medications: 24 }),
    });
    await expect.poll(() => document.querySelectorAll("main tr[data-print-medication]").length).toBe(24);
    const html = markedHtml((main) => [
      ...[...main.querySelectorAll<HTMLElement>("tr[data-print-medication] th")].map(
        (el, i) => [`row-${i}`, el] as const,
      ),
      ...[...main.querySelectorAll<HTMLElement>("[data-print-sheet-part] thead tr")].map(
        (el, i) => [`heads-${i}`, el.querySelector<HTMLElement>("th")!] as const,
      ),
    ]);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      for (const { width, height } of pages) expect(width).toBeLessThan(height);
      const on = pages.map((page) => Object.keys(page.marks));
      const listed = on.filter((names) => names.some((name) => name.startsWith("row-")));
      expect(listed.length).toBeGreaterThan(1);
      for (const [n, names] of listed.entries()) expect(names).toContain(`heads-${n}`);
      expect(on.flat().filter((name) => name.startsWith("row-"))).toHaveLength(24);
      expect(pages.flatMap((page) => Object.values(page.marks)).filter((mark) => mark.pieces > 1)).toEqual(
        [],
      );
    }
  });

  test("notes longer than their sheet go on under their titles, the profile's too: no line cut, no sheet without one", async () => {
    const visit = fx.event({ title: "Checkup", occurredAt: fromNow(72) });
    const lines = Array.from(
      { length: 90 },
      (_, n) => `Example line ${n + 1} of a long note, kept by the family.`,
    );
    const doc = new Y.Doc();
    const item = (text: string) => {
      const [li, paragraph] = [new Y.XmlElement("listItem"), new Y.XmlElement("paragraph")];
      paragraph.insert(0, [new Y.XmlText(text)]);
      li.insert(0, [paragraph]);
      return li;
    };
    const list = new Y.XmlElement("bulletList");
    list.insert(0, lines.map(item));
    doc.getXmlFragment(NOTE_FRAGMENT).push([list]);
    await renderWithDevice({
      route: ROUTE,
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=front,${visitNotesPage.id}`,
      role: "owner",
      bareDevice: true,
      fixtures: [
        fx.group(),
        fx.recipient({ notes: lines.join("\n") }),
        fx.member({ userId: TEST_USER.id, role: "owner" }),
        visit,
        fx.document({ ownerId: visit.id, text: lines.join("\n"), snapshot: encodeNoteDoc(doc) }),
      ],
    });
    await expect
      .poll(() => document.querySelectorAll("[data-visit-event-notes] li").length)
      .toBe(lines.length);
    const html = markedHtml((main) => [
      ...[...main.querySelectorAll<HTMLElement>("[data-booklet-header], [data-print-continued]")].map(
        (el, i) => [`title-${i}`, el] as const,
      ),
      ...[...main.querySelectorAll<HTMLElement>("[data-visit-event-notes] li")].map(
        (el, i) => [`line-${i}`, el] as const,
      ),
    ]);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      expect(pages.length).toBeGreaterThan(3);
      for (const [n, page] of pages.entries())
        expect(
          // A next sheet's own is in the one before too, as a sliver at the break.
          Object.entries(page.marks).filter(([name, m]) => name.startsWith("title-") && m.right - m.left > 5),
          `sheet ${n + 1}`,
        ).toHaveLength(1);
      const printed = pages.flatMap((page) => Object.entries(page.marks));
      expect(printed.filter(([name]) => name.startsWith("line-"))).toHaveLength(lines.length);
      expect(printed.filter(([, mark]) => mark.pieces > 1)).toEqual([]);
    }
  });

  test.each([
    ["crossed out", "strike", "s"],
    ["underlined", "underline", "u"],
  ])(
    "an amount %s in a note is so on paper, and whole: no block inside the line's own element",
    async (_how, mark, tag) => {
      const visit = fx.event({ title: "Checkup", occurredAt: fromNow(72) });
      const doc = new Y.Doc();
      const text = new Y.XmlText();
      const paragraph = new Y.XmlElement("paragraph");
      paragraph.insert(0, [text]);
      doc.getXmlFragment(NOTE_FRAGMENT).push([paragraph]);
      text.insert(0, "20 mg at night", { [mark]: true });
      await renderWithDevice({
        route: ROUTE,
        url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${visitNotesPage.id}`,
        role: "owner",
        bareDevice: true,
        fixtures: [
          fx.group(),
          fx.recipient(),
          fx.member({ userId: TEST_USER.id, role: "owner" }),
          visit,
          fx.document({ ownerId: visit.id, text: "20 mg at night", snapshot: encodeNoteDoc(doc) }),
        ],
      });
      const struck = () => document.querySelector(`[data-visit-event-notes] ${tag}`);
      await expect.poll(() => struck()?.textContent).toBe("20 mg at night");
      await commands.media("print");
      // CSS draws the line through what is inline in it, never into a block there.
      await expect
        .poll(() =>
          [...(struck()?.querySelectorAll("*") ?? [])].map((el) => {
            const { display, whiteSpace } = getComputedStyle(el);
            return [el.textContent, display, whiteSpace];
          }),
        )
        .toEqual([["20 mg", "inline", "nowrap"]]);
    },
  );

  test("a medicine's strength is never parted from its unit, whichever sheet names it", async () => {
    await openWorld(
      "short",
      ["medications", "emergency", "schedule", "routine", weeklyPage.id, logPage.id],
      undefined,
      [
        fx.medication({
          name: "Example syrup",
          strength: "400 mg/5 mL",
          schedule: { type: "asNeeded", maxPerDay: 4, minMinutes: 360 },
        }),
      ],
    );
    await expect.poll(() => document.body.textContent).toContain("400 mg/5 mL");
    await commands.media("print");
    const parted = [...document.querySelectorAll("main [data-booklet-page]")].flatMap((page) => {
      const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (walker.nextNode()) {
        const { data, parentElement } = walker.currentNode as Text;
        if (/\d (?:mg|mcg|IU|mL)\b/.test(data) && getComputedStyle(parentElement!).display !== "inline-block")
          found.push(`${(page as HTMLElement).dataset.bookletPage}: ${data}`);
      }
      return found;
    });
    expect(parted).toEqual([]);
  });

  // Turned in the PDF: across the sheet is up the page. Letter's ten inches, on A4 in its middle.
  test("a landscape sheet is as wide on A4 as on Letter, in the paper's middle", async () => {
    await openWorld("short", ["front", weeklyPage.id]);
    const html = markedHtml((main) =>
      [...main.querySelectorAll<HTMLElement>("[data-booklet-page]")].map(
        (el) => [el.dataset.bookletPage ?? "", el] as const,
      ),
    );
    for (const format of FORMATS) {
      const pages = await commands.printedPages(html, format);
      const sheets = pages.flatMap(({ height, marks }) =>
        Object.values(marks).map((m) => ({ height, ...m })),
      );
      expect(sheets).toHaveLength(2);
      for (const { height, top, bottom } of sheets) {
        expect(Math.abs(top - bottom - 720)).toBeLessThan(1.5);
        expect(Math.abs(height - top - bottom)).toBeLessThan(1.5);
      }
    }
  });

  test("a visit note's tall photo stays whole on one sheet", async () => {
    const visit = fx.event({ title: "Checkup", occurredAt: fromNow(72) });
    const photoId = crypto.randomUUID();
    const doc = new Y.Doc();
    const photo = new Y.XmlElement(NOTE_PHOTO_NODE);
    doc.getXmlFragment(NOTE_FRAGMENT).push([photo]);
    photo.setAttribute("id", photoId);
    const store = newDocumentStore();
    const preview = await drawnJpeg(400, 1600);
    store.documents.push(
      await sealDocument(store, { id: photoId, kind: "entry", entryId: visit.id, name: "Rash", preview }),
    );
    await renderWithDevice({
      route: ROUTE,
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${visitNotesPage.id}`,
      role: "owner",
      connected: true,
      api: documentHandlers(store, "owner", () => Promise.resolve()),
      fixtures: [
        fx.group(),
        fx.recipient(),
        fx.member({ userId: TEST_USER.id, role: "owner" }),
        visit,
        fx.document({ ownerId: visit.id, text: "", snapshot: encodeNoteDoc(doc) }),
        documentRows(store, "owner"),
      ],
    });
    const drawn = () => document.querySelector<HTMLImageElement>("main img[data-note-photo]");
    await expect.poll(() => drawn()?.naturalHeight).toBe(1600);
    const src = drawn()!.src;
    // The printed copy is another page, which can't read this one's blob: its picture goes along. A picture holds no
    // link, so the mark is on a box that fits it.
    const html = markedHtml((main) => {
      const img = main.querySelector<HTMLImageElement>("img[data-note-photo]")!;
      const box = document.createElement("div");
      box.style.cssText = "position:relative;width:fit-content";
      img.replaceWith(box);
      box.append(img);
      return [["photo", box]];
    }).replace(src, `data:image/jpeg;base64,${btoa(String.fromCharCode(...preview))}`);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      const photos = pages.flatMap((page) => Object.values(page.marks));
      expect(photos.map((mark) => mark.pieces)).toEqual([1]);
      // Turned in the PDF: the photo's height runs across the page. Far more than a line, so the picture is there.
      const [printed] = photos;
      expect((printed?.right ?? 0) - (printed?.left ?? 0)).toBeGreaterThan(200);
    }
  });

  test("allergies and conditions that fill a sheet: the medication list starts on the next, under its headings", async () => {
    await openWorld("family", ["medications"], { allergies: 60, conditions: 60, medications: 3 });
    const html = markedHtml((main) => [
      ["heads", main.querySelector<HTMLElement>("[data-print-sheet-part] thead th")!],
      ...[...main.querySelectorAll<HTMLElement>("tr[data-print-medication] th")].map(
        (el, i) => [`row-${i}`, el] as const,
      ),
    ]);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      const on = pages.map((page) => Object.keys(page.marks));
      expect(on[0]).toEqual([]);
      const list = on.filter((names) => names.length);
      expect(list).toHaveLength(1);
      expect(list[0]).toEqual(expect.arrayContaining(["heads", "row-0", "row-1", "row-2"]));
    }
  });

  test.each([
    ["short", false],
    ["long", true],
  ] as const)(
    "a %s weekly chart: each of its sheets opens with the days; no row is cut, no group named without its rows",
    async (size, runsOver) => {
      await openWorld(size, [weeklyPage.id]);
      const tables = document.querySelectorAll("main [data-week-table]").length;
      expect(tables > 1).toBe(runsOver);
      const html = markedHtml((main) =>
        [...main.querySelectorAll<HTMLElement>("[data-week-table]")].flatMap((table, n) => [
          [`${n}-days`, table.querySelector<HTMLElement>("th[data-week-day]")!] as const,
          ...[...table.querySelectorAll<HTMLElement>("tbody tr > :first-child")].map(
            (el, i) => [`${n}-row-${i}`, el] as const,
          ),
        ]),
      );
      for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
        expectInside(pages);
        // Each of the chart's tables is one sheet: what it was counted to hold, it holds.
        expect(pages).toHaveLength(tables);
        for (const [n, page] of pages.entries()) {
          expect(Object.keys(page.marks)).toContain(`${n}-days`);
          expect(Object.keys(page.marks).filter((name) => !name.startsWith(`${n}-`))).toEqual([]);
          expect(Object.values(page.marks).filter((mark) => mark.pieces > 1)).toEqual([]);
        }
      }
    },
  );

  // `each`: the check-ins, the front's foot and the people's line.
  const expectOnePaper = async (each: { front: number; back: number }) => {
    const parts = "[data-timeline-checkin], [data-timeline-handoff], [data-sheet-legend]";
    const html = markedHtml((main) =>
      [...main.querySelectorAll<HTMLElement>("[data-timeline-side]")].flatMap((side) =>
        [...side.querySelectorAll<HTMLElement>(parts)].map(
          (el, i) => [`${side.dataset.timelineSide}-${i}`, el] as const,
        ),
      ),
    );
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      const on = pages.map((page) => Object.keys(page.marks).map((name) => name.split("-")[0]));
      expect(on).toEqual([
        Array.from({ length: each.front }, () => "front"),
        Array.from({ length: each.back }, () => "back"),
      ]);
      expect(pages.flatMap((page) => Object.values(page.marks)).every((mark) => mark.pieces === 1)).toBe(
        true,
      );
    }
  };
  test("the Timeline sheet is one paper: a front and a back, each part whole", async () => {
    await openWorld("family", [timelinePage.id]);
    await expectOnePaper({ front: 5, back: 5 });
  });
  test("a chosen Timeline sheet that is full is one paper too", async () => {
    const device = await openWorld("family", [timelinePage.id]);
    await device.sync(sheetChoice({ pain: true, vitals: [...VITAL_TYPES] }));
    await expect.poll(() => document.querySelectorAll("main [data-timeline-checkin]").length).toBe(5);
    await expectOnePaper({ front: 4, back: 4 });
  });

  // Safari repeats no column heads on a second page and cuts a row in two there (B-3855), so the log's heads and
  // its last row must share a page: the key's when it leaves room, else the next.
  const logEnds = (main: HTMLElement) => {
    const head = main.querySelector<HTMLElement>("[data-as-needed-table] th");
    const end = [...main.querySelectorAll<HTMLElement>("[data-as-needed-table] td")].at(-1);
    if (!head || !end) throw new Error("no table");
    return [
      [`${logPage.id}-first`, head],
      [`${logPage.id}-end`, end],
    ] as const;
  };
  test.each([
    ["turned", 3, "", "1 tablet", 1],
    ["turned", 9, "", "1 tablet", 2],
    ["as Safari prints it", 3, SAFARI, "1 tablet", 1],
    // Each key line wraps to two.
    ["as Safari prints it", 13, SAFARI, "1 to 2 tablets by mouth with a full glass of water and food", 2],
  ] as const)(
    "the as-needed log, %s with %i medications, keeps its rows under their heads",
    async (_how, count, css, dose, sheets) => {
      await renderWithDevice({
        route: ROUTE,
        url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${logPage.id}`,
        role: "owner",
        bareDevice: true,
        fixtures: [
          fx.group(),
          fx.recipient(),
          fx.member({ userId: TEST_USER.id, role: "owner" }),
          ...Array.from({ length: count }, (_, n) =>
            fx.medication({
              name: `Examplol ${n}`,
              dose,
              schedule: { type: "asNeeded", maxPerDay: 4, minMinutes: 360 },
            }),
          ),
        ],
      });
      await expect.poll(() => document.querySelectorAll("[data-as-needed-med]").length).toBe(count);

      for (const format of ["Letter", "A4"] as const) {
        const pages = await commands.printedPages(markedHtml(logEnds, css), format);
        const pageOf = (name: string) => pages.findIndex((page) => `${logPage.id}-${name}` in page.marks);
        expect(pageOf("first"), format).toBeGreaterThanOrEqual(0);
        expect(pageOf("end"), format).toBe(pageOf("first"));
        expect(pages, format).toHaveLength(sheets);
      }
    },
  );
});

// Boxes going over one by one would spend a sheet on a single empty one (B-5156); a row cut in two can't be ticked.
test.each([
  [9, 1],
  [10, 2],
  [14, 2],
  [34, 3],
])(
  "the to-do sheet with %i todos: no row is cut, each sheet has its headings, the boxes for new ones stay together",
  async (count, sheets) => {
    await renderWithDevice({
      route: ROUTE,
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${todosPage.id}`,
      role: "owner",
      bareDevice: true,
      fixtures: [
        fx.group(),
        fx.recipient(),
        fx.member({ userId: TEST_USER.id, role: "owner" }),
        ...Array.from({ length: count }, (_, n) => todo({ title: `Example task ${n}` })),
      ],
    });
    await expect.poll(() => document.querySelectorAll("[data-booklet-todo]").length).toBe(count);
    const marks = (main: HTMLElement) =>
      [
        ["heads", "[data-todo-heads] > :first-child"],
        ["row", "[data-booklet-todo] > :first-child"],
        ["box", "[data-booklet-new-todo]"],
      ].flatMap(([name, selector]) =>
        [...main.querySelectorAll<HTMLElement>(selector!)].map((el, i) => [`${name}-${i}`, el] as const),
      );
    const html = markedHtml(marks);
    for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
      expectInside(pages);
      expect(pages).toHaveLength(sheets);
      const on = pages.map((page) => Object.keys(page.marks));
      expect(pages.flatMap((page) => Object.values(page.marks)).filter((mark) => mark.pieces > 1)).toEqual(
        [],
      );
      for (const names of on)
        expect(names.some((name) => name.startsWith("heads-"))).toBe(
          names.some((name) => name.startsWith("row-")),
        );
      expect(on.filter((names) => names.some((name) => name.startsWith("box-")))).toHaveLength(1);
    }
  },
);

/** Print pressed: the sheets with marks have them. */
const marked = async (frames: number) => {
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  await userEvent.click(screen.getByRole("button", { name: "Print" }));
  await expect.poll(() => print.mock.calls.length).toBe(1);
  print.mockRestore();
  expect(document.querySelectorAll("main [data-sheet-mark]")).toHaveLength(4 * frames);
  expect(document.querySelectorAll("main [data-sheet-code]")).toHaveLength(2 * frames);
};

test("the sheets with corner marks print whole inside the margins, a paper each, and theirs is a foot in one line", async () => {
  await openWorld("long", [todosPage.id, timelinePage.id, weeklyPage.id]);
  const frames = document.querySelectorAll("main [data-sheet-frame]").length;
  expect(frames).toBeGreaterThan(4);
  await marked(frames);
  // A frame's box is the sheet with its marks.
  const html = markedHtml((main) =>
    [...main.querySelectorAll<HTMLElement>("[data-sheet-frame]")].map((el, i) => [`frame-${i}`, el] as const),
  );
  for (const pages of await Promise.all(FORMATS.map((format) => commands.printedPages(html, format)))) {
    expectInside(pages);
    const on = pages.map((page) => Object.keys(page.marks));
    expect(on.filter((names) => names.length)).toEqual(
      Array.from({ length: frames }, (_, i) => [`frame-${i}`]),
    );
    expect(pages.flatMap((page) => Object.values(page.marks)).filter((mark) => mark.pieces > 1)).toEqual([]);
    for (const [i, { text }] of pages.entries())
      expect(text.includes(` · Printed Jun 9, 2027 · ${i + 1} / ${pages.length}`), `sheet ${i + 1}`).toBe(
        // Every sheet's head says "· Printed", too: the foot's has the sheet's number.
        on[i]!.length > 0,
      );
  }
});

test.each(["en", "es"] as const)(
  "no to-do's words run out of their row, however long or wide (%s)",
  async (locale) => {
    await applyLanguage(locale);
    const words = locale === "es" ? "Preguntar por la rehabilitación y los medicamentos " : "Warm milk MWMW ";
    const title = (text: string) => text.repeat(200).slice(0, 200).trim();
    const chain = Array.from({ length: 5 }, (_, n) => ({
      id: `7c1d2e30-5a6b-4c7d-8e9f-0a1b2c3d000${n}`,
      title: title(words),
    }));
    await renderWithDevice({
      route: ROUTE,
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${todosPage.id}`,
      role: "owner",
      bareDevice: true,
      fixtures: [
        fx.group(),
        fx.recipient(),
        fx.member({ userId: TEST_USER.id, role: "owner" }),
        ...["W", "m", "i", "W ", "漢", "🦽", words].map((text) =>
          todo({
            title: title(text),
            dueOn: "2027-06-07",
            dueTime: "23:59",
            assigneeName: "Wilhelmina Montgomery-Wadsworth the Younger",
          }),
        ),
        ...chain.map((one, n) => todo({ ...one, ...(n ? { parentId: chain[n - 1]!.id } : {}) })),
      ],
    });
    await expect.poll(() => document.querySelectorAll("[data-booklet-todo]").length).toBe(12);
    await document.fonts.ready;
    await commands.media("print");
    for (const row of document.querySelectorAll<HTMLElement>("[data-booklet-todo]")) {
      const box = row.getBoundingClientRect();
      for (const cell of row.querySelectorAll<HTMLElement>("[data-todo-field]")) {
        if (!cell.textContent) continue;
        const range = document.createRange();
        range.selectNodeContents(cell);
        const text = range.getBoundingClientRect();
        const said = `${cell.dataset.todoField} of ${row.textContent.slice(0, 20)}`;
        expect(text.top, said).toBeGreaterThanOrEqual(box.top - 0.5);
        expect(text.bottom, said).toBeLessThanOrEqual(box.bottom + 0.5);
        expect(text.right, said).toBeLessThanOrEqual(box.right);
      }
    }
  },
);

describe("the foot", () => {
  test.each([
    ["a short name", "Pat Example", "Pat Example"],
    [
      "a name too long for the line, cut",
      `Pat "Q" ${"Longname-Example ".repeat(12)}`,
      /Pat "Q" Longname-Example .*…/,
    ],
  ])("on every sheet, one that runs over and a turned one too: %s", async (_what, displayName, start) => {
    await renderWithDevice({
      route: ROUTE,
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${weeklyPage.id},${todosPage.id}`,
      role: "owner",
      bareDevice: true,
      fixtures: [
        fx.group(),
        fx.recipient({ preferredName: displayName }),
        fx.member({ userId: TEST_USER.id, role: "owner" }),
        ...Array.from({ length: 40 }, (_, n) => todo({ title: `Example task ${n}` })),
      ],
    });
    await expect.poll(() => document.querySelectorAll("[data-booklet-todo]").length).toBe(40);
    for (const format of ["Letter", "A4"] as const) {
      const pages = await commands.printedPages(markedHtml(NOTHING), format);
      expect(pages.length).toBeGreaterThan(2);
      for (const [i, { text }] of pages.entries()) {
        expect(text).toMatch(start);
        expect(text).toContain(`Printed Jun 9, 2027 · ${i + 1} / ${pages.length}`);
      }
    }
  });
});
