import { beforeAll, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { madeUpPdf } from "../../../test/madeUpPdf";
import { PdfView } from "./PdfPages";

// A stored PDF drawn in its sheet and over the whole screen. Made-up pages only.

const NAME = "Care plan";
/** Dark on every machine, where small letters may come out pale. */
const DARK = { x: 100, top: 300, width: 600, height: 400, as: "scan" } as const;
const PLAN = madeUpPdf([
  [{ x: 0, top: 0, text: "Walk after breakfast" }, DARK],
  [{ x: 0, top: 0, text: "Rest at noon" }, DARK],
  [{ x: 0, top: 0, text: "Call the clinic on Friday" }, DARK],
]);

const open = async (file: Blob, newTab: boolean) => {
  const url = URL.createObjectURL(file);
  onTestFinished(() => URL.revokeObjectURL(url));
  await render(<PdfView file={file} name={NAME} newTab={newTab ? url : null} unread={<p>Not shown</p>} />);
  return url;
};
const shown = () => page.getByLabelText(`Enlarge: ${NAME}`);
/** How many of a drawn page's points are ink. */
const ink = (canvas: HTMLCanvasElement | null | undefined) => {
  const points =
    canvas?.width && canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!points) return 0;
  let dark = 0;
  for (let i = 0; i < points.length; i += 4) if (points[i]! < 128) dark++;
  return dark;
};
const full = () => document.querySelector<HTMLDialogElement>("[data-document-full]");
const canvasOf = (n: number) =>
  full()?.querySelector<HTMLCanvasElement>(`[data-document-page="${n}"] canvas`);

// The PDF package is a chunk of its own, slow the first time.
beforeAll(async () => void (await import("~/lib/scan/webPdf")));

test("the first page is drawn, with how many there are; a tap opens every page over the screen, which enlarge where they are tapped", async () => {
  await open(PLAN, false);
  const pages = () => document.querySelector("[data-document-pages]")?.getAttribute("data-document-pages");
  await expect.poll(pages).toBe("3");
  expect(document.querySelector("[data-document-text-lost]")).toBeNull();
  expect(ink(shown().element().querySelector("canvas"))).toBeGreaterThan(0);

  await userEvent.click(shown());
  await expect.poll(() => full()?.open).toBe(true);
  await expect.poll(() => ink(canvasOf(3))).toBeGreaterThan(0);
  const small = canvasOf(1)!.width;

  // What is under the finger stays under it, and is drawn again as sharp as it is large.
  const first = full()!.querySelector('[data-document-page="1"]')!;
  const before = first.getBoundingClientRect();
  const at = { x: before.left + before.width * 0.25, y: before.top + before.height * 0.5 };
  first.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: at.x, clientY: at.y }));
  await expect.poll(() => full()?.dataset.documentFull).toBe("2.50");
  const after = first.getBoundingClientRect();
  expect(after.width / before.width).toBeCloseTo(2.5, 1);
  expect((at.x - after.left) / after.width).toBeCloseTo(0.25, 1);
  await expect.poll(() => canvasOf(1)?.width ?? 0).toBeGreaterThan(small);

  await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
  await expect.poll(full).toBeNull();
  await expect.element(shown()).toBeVisible();
});

test("on the website the page is the way to the PDF in a new tab", async () => {
  const url = await open(PLAN, true);
  await expect.element(shown()).toHaveAttribute("href", url);
  await expect.element(shown()).toHaveAttribute("target", "_blank");
});

test("a PDF that can't be drawn gives way to what the sheet shows for it", async () => {
  await open(new Blob(["%PDF-1.4\nnothing\n%%EOF\n"], { type: "application/pdf" }), false);
  await expect.element(page.getByText("Not shown")).toBeVisible();
  expect(shown().query()).toBeNull();
});

test("a first page that can't be drawn leaves the way to the others", async () => {
  // As on a phone out of memory for it.
  const none = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementationOnce(() => null);
  onTestFinished(() => none.mockRestore());
  await open(PLAN, false);
  await expect
    .poll(() => document.querySelector("[data-document-pdf]"))
    .toHaveAttribute("data-document-pdf", "drawn");
  expect(shown().element().querySelector("canvas")).toBeNull();
  expect(shown().element().textContent).not.toBe("");
  await userEvent.click(shown());
  await expect.poll(() => ink(canvasOf(2))).toBeGreaterThan(0);
});

test("a PDF whose letters need a table the reader lacks says that text may be missing", async () => {
  const lost = () => document.querySelector("[data-document-text-lost]");
  // Japanese by a table of its own, and no font in the file.
  const japanese = (await PLAN.text()).replace(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont /Made-Up /Encoding /90ms-RKSJ-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Made-Up /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> >>] >>",
  );
  await open(new Blob([japanese], { type: "application/pdf" }), false);
  await expect.poll(lost).not.toBeNull();
  await userEvent.click(shown());
  await expect.poll(() => full()?.textContent).toContain(lost()!.textContent);
});
