import { expect, onTestFinished, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { applyLanguage } from "../../lib/i18n/language";
import { pasteRow, scanRow } from "~/lib/scan/scanRow";
import { ScanFoot } from "./ScanFoot";

// Every row a scanner can show (B-4373): one line inside its margins on the narrowest phone, in both languages,
// with the one primary's right edge always at the same place.

const live = { another: true, running: true };
const ROWS = [
  scanRow(live),
  scanRow({ ...live, kept: true }),
  scanRow({ ...live, filled: true }),
  scanRow({ running: true, filled: true }),
  scanRow({ another: true, pdfFirst: true }),
  scanRow({ another: true, pdfFirst: true, kept: true }),
  scanRow({ another: true, photosOnly: true, kept: true }),
  { ways: pasteRow({ typed: false, read: false, pdfOnly: false }) },
  { ways: pasteRow({ typed: true, read: true, pdfOnly: true }) },
  { ways: ["cancel", "start"] as const },
].map(({ ways }) => ways);

test.each([
  ["en", 320],
  ["es", 320],
  ["en", 390],
  ["es", 390],
] as const)("%s at %i px: one line, one primary, at one place", async (language, width) => {
  await page.viewport(width, 640);
  await applyLanguage(language);
  onTestFinished(async () => {
    await applyLanguage("en");
  });
  await render(
    <>
      {ROWS.flatMap((ways) => [
        <div key={ways.join()} data-foot="" className="px-4">
          <ScanFoot ways={ways} onWay={{}} />
        </div>,
        <div key={`${ways.join()} working`} data-foot="" className="px-4">
          <ScanFoot ways={ways} working onWay={{}} />
        </div>,
      ])}
    </>,
  );
  const feet = [...document.querySelectorAll<HTMLElement>("[data-foot]")];
  expect(feet).toHaveLength(ROWS.length * 2);
  for (const foot of feet) {
    const row = foot.querySelector<HTMLElement>("[data-scan-ways]")!;
    const said = `${language} ${width} ${row.dataset.scanWays}`;
    const buttons = [...foot.querySelectorAll("button")];
    const boxes = buttons.map((one) => one.getBoundingClientRect());
    const left = Math.min(...boxes.map((box) => box.left));
    const right = Math.max(...boxes.map((box) => box.right));
    expect(new Set(boxes.map(({ top }) => top)).size, said).toBe(1);
    expect(left, said).toBeGreaterThanOrEqual(16);
    expect(right, said).toBeCloseTo(width - 16, 0);
    expect(foot.querySelectorAll(".btn-primary"), said).toHaveLength(1);
    expect(buttons.at(-1)?.classList.contains("btn-primary"), said).toBe(true);
  }
});
