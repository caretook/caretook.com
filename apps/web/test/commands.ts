import type { BrowserCommand } from "vitest/node";

// Commands a component test can run on the Playwright page around it (they
// run in Node, beside Chromium): what the page itself can't do.
//
//   import { commands } from "vitest/browser";
//   await commands.colorScheme("dark");

/** The device's `prefers-color-scheme` (what the System theme follows); null resets it. */
const colorScheme: BrowserCommand<[scheme: "light" | "dark" | null]> = async (ctx, scheme) => {
  if (ctx.provider.name !== "playwright") throw new Error("colorScheme needs the Playwright provider");
  await (ctx as unknown as { page: { emulateMedia(o: object): Promise<void> } }).page.emulateMedia({
    colorScheme: scheme,
  });
};

/** Presses the real mouse once at a point of the page around the tests' frame (`test/click.ts`). */
const pressAt: BrowserCommand<[x: number, y: number]> = async (ctx, x, y) => {
  if (ctx.provider.name !== "playwright") throw new Error("pressAt needs the Playwright provider");
  await (
    ctx as unknown as { page: { mouse: { click(x: number, y: number): Promise<void> } } }
  ).page.mouse.click(x, y);
};

/** Print media on (true) or off (false), as Chrome lays a page out to print it. */
const printMedia: BrowserCommand<[on: boolean]> = async (ctx, on) => {
  if (ctx.provider.name !== "playwright") throw new Error("printMedia needs the Playwright provider");
  await (ctx as unknown as { page: { emulateMedia(o: object): Promise<void> } }).page.emulateMedia({
    media: on ? "print" : null,
  });
};

/** The page's media type: "print" lays it out as printing would (`@media print`); null resets it. */
const media: BrowserCommand<[type: "print" | "screen" | null]> = async (ctx, type) => {
  if (ctx.provider.name !== "playwright") throw new Error("media needs the Playwright provider");
  await (ctx as unknown as { page: { emulateMedia(o: object): Promise<void> } }).page.emulateMedia({
    media: type,
  });
};

/** A printed page in points, and where each `https://print.test/<name>` link in the HTML landed on it (`pieces`: more than one for a link cut in two there). */
export type PrintedPage = {
  width: number;
  height: number;
  /** Its text, in the order printed. */
  text: string;
  marks: Record<string, { left: number; right: number; bottom: number; top: number; pieces: number }>;
};

/** What `printedPages` uses of a Playwright page. */
type PdfPage = {
  setContent(html: string): Promise<void>;
  pdf(o: { format: string }): Promise<Uint8Array>;
  close(): Promise<void>;
};

const MARK_URL = "https://print.test/";

/** Prints `html` to a PDF as Chromium's own print does (a CSS page size wins over `format`) and measures its pages. */
const printedPages: BrowserCommand<[html: string, format: "Letter" | "A4"]> = async (
  ctx,
  html,
  format,
): Promise<PrintedPage[]> => {
  if (ctx.provider.name !== "playwright") throw new Error("printedPages needs the Playwright provider");
  const page = await (ctx as unknown as { context: { newPage(): Promise<PdfPage> } }).context.newPage();
  try {
    await page.setContent(html);
    const data = new Uint8Array(await page.pdf({ format }));
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({ data });
    try {
      const pdf = await task.promise;
      const pages: PrintedPage[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const sheet = await pdf.getPage(n);
        const { width, height } = sheet.getViewport({ scale: 1 });
        const marks: PrintedPage["marks"] = {};
        for (const link of (await sheet.getAnnotations()) as { url?: string; rect: number[] }[]) {
          if (!link.url?.startsWith(MARK_URL)) continue;
          const [left = NaN, bottom = NaN, right = NaN, top = NaN] = link.rect;
          const name = link.url.slice(MARK_URL.length);
          const had = marks[name];
          marks[name] = {
            left: Math.min(left, had?.left ?? left),
            right: Math.max(right, had?.right ?? right),
            bottom: Math.min(bottom, had?.bottom ?? bottom),
            top: Math.max(top, had?.top ?? top),
            pieces: (had?.pieces ?? 0) + 1,
          };
        }
        const { items } = await sheet.getTextContent();
        const text = items.map((item) => ("str" in item ? item.str : "")).join("");
        pages.push({ width, height, text, marks });
      }
      return pages;
    } finally {
      await task.destroy();
    }
  } finally {
    await page.close();
  }
};

export const deviceCommands = { pressAt, colorScheme, printMedia, media, printedPages };

declare module "vitest/browser" {
  interface BrowserCommands {
    pressAt: (x: number, y: number) => Promise<void>;
    colorScheme: (scheme: "light" | "dark" | null) => Promise<void>;
    printMedia: (on: boolean) => Promise<void>;
    media: (type: "print" | "screen" | null) => Promise<void>;
    printedPages: (html: string, format: "Letter" | "A4") => Promise<PrintedPage[]>;
  }
}
