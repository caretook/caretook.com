// The UI primitives on a real check build: only what the production CSS
// (Tailwind and daisyUI as built) and the CSP decide. One pass at a phone's
// width in dark and one at a desktop's in light: the user menu opens on a dark
// or light surface, the add sheet is full screen at 420 and centred at 1280 on
// the theme's surface, and nothing (React Aria's styles included) breaks the
// CSP or throws. And the website's PDF reader, whose package starts a worker
// of its own: it reads a PDF under the same CSP.
//
// Behaviour is in component tests, which run the same screens in Chromium
// against the test device: every menu, sheet, popover, confirm, chip group,
// field, tooltip and the date field's fit, by tap and by keyboard, with
// Escape and focus (components/ui/inScreens.browser.test.tsx,
// components/ui/primitives.browser.test.tsx), and account and group settings
// (routes/app/settings/settings.browser.test.tsx,
// routes/app/groups/settings/groupSettings.browser.test.tsx).
import {
  DEV_FAMILY,
  DEV_FAMILY_TIMELINE,
  addButton,
  addToTimeline,
  expect,
  signIn,
  test,
} from "./fixtures.mjs";

/** Lightness (0–1) of the first opaque background at or above `el`: oklch or oklab (a mixed one) from the theme, or rgb. */
const lightness = (el) => {
  for (; el; el = el.parentElement) {
    const bg = getComputedStyle(el).backgroundColor;
    if (!bg || bg === "transparent" || /rgba\(.*, 0\)$/.test(bg)) continue;
    const ok = bg.match(/okl(?:ch|ab)\(([\d.]+)(%?)/);
    if (ok) return ok[2] ? Number(ok[1]) / 100 : Number(ok[1]);
    const rgb = bg.match(/rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)/);
    if (rgb) return (0.2126 * rgb[1] + 0.7152 * rgb[2] + 0.0722 * rgb[3]) / 255;
    return null;
  }
  return null;
};
const themed = (l, scheme) => l !== null && (scheme === "dark" ? l < 0.45 : l > 0.75);

for (const [width, scheme, tag] of [
  [420, "dark", "@smoke"],
  [1280, "light", undefined],
]) {
  test(`${width} ${scheme}`, tag ? { tag } : {}, async ({ device }) => {
    const { page, errors } = await device("ui", { viewport: { width, height: 900 }, colorScheme: scheme });
    await signIn(page, "member@example.com");
    await page.goto(DEV_FAMILY_TIMELINE);
    const user = page.locator('header [data-region="user"] button[aria-label^="Account menu for"]');
    const add = addButton(page);
    await expect(page.locator("main ol > li").first()).toBeVisible({ timeout: 45_000 });
    await expect(user).toBeVisible();
    await expect(add).toBeVisible();

    const menu = page.getByRole("menu");
    await test.step(`user menu: a click opens it on a ${scheme} surface`, async () => {
      await user.click();
      await expect(menu).toBeVisible();
      expect.soft(themed(await menu.evaluate(lightness), scheme), "the menu's surface").toBe(true);
    });
    // Closed with Escape once the open menu has focus (its keyboard is a component test).
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    const dialogs = page.locator('[role="dialog"], dialog[open]');
    await test.step(`add sheet: ${width < 640 ? "the full screen" : "a centred dialog"}, on a ${scheme} surface`, async () => {
      await addToTimeline(page, "Symptom");
      await expect(dialogs).toHaveCount(1, { timeout: 15_000 });
      await expect(dialogs.locator("form")).toBeVisible();
      // The sheet's surface, measured once its animations finish. Re-read until it has a box: under
      // load the panel can still be unlaid (or replaced, its old node detached) just after the form
      // shows, and a read then gives 0×0 against the viewport (B-808).
      const measure = () =>
        dialogs.first().evaluate(async (start) => {
          let el = start;
          while (el && getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)") el = el.parentElement;
          await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {})));
          const r = el.getBoundingClientRect();
          const o = el.parentElement.getBoundingClientRect();
          return {
            top: Math.round(r.top),
            left: Math.round(r.left - o.left),
            width: Math.round(r.width),
            height: Math.round(r.height),
            bottom: r.bottom,
            vw: Math.round(o.width),
            vh: innerHeight,
          };
        });
      let g;
      await expect
        .poll(async () => ((g = await measure()), g.width > 0 && g.height > 0 && g.vw > 0), {
          message: "the sheet's surface has a box",
          timeout: 10_000,
        })
        .toBe(true);
      expect
        .soft(themed(await dialogs.first().evaluate(lightness), scheme), "the sheet's surface")
        .toBe(true);
      if (width < 640) expect.soft(g).toMatchObject({ top: 0, left: 0, width: g.vw, height: g.vh });
      else {
        expect.soft(g.bottom, JSON.stringify(g)).toBeLessThan(g.vh);
        expect.soft(Math.abs(g.left * 2 + g.width - g.vw), JSON.stringify(g)).toBeLessThanOrEqual(2);
      }
    });
    // A CSP violation fails the test by itself (fixtures.mjs).
    await test.step("no exception", () => {
      expect(errors.filter((e) => e.includes("exception]"))).toEqual([]);
    });
  });
}

/** A made-up one-page PDF of typed lines, as the reader's own tests make them (apps/web/test/madeUpPdf.ts). */
const madeUpPdf = (lines) => {
  const drawn = lines.map((line, i) => `BT /F1 12 Tf 40 ${700 - 24 * i} Td (${line}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`,
  ];
  let file = "%PDF-1.4\n";
  const starts = objects.map((object, i) => {
    const at = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(file, "latin1");
};

test("a PDF is read in the browser, under the CSP", async ({ device }) => {
  const { page, errors } = await device("pdf", { viewport: { width: 1280, height: 900 } });
  await signIn(page, "member@example.com");
  await page.goto(`/app/groups/${DEV_FAMILY}/medications/list/new`);
  const open = page.locator('[data-scan-button="paste"]');
  await expect(open).toBeVisible({ timeout: 45_000 });
  await open.click();
  await page.locator("[data-scan-file]").setInputFiles({
    name: "made-up-list.pdf",
    mimeType: "application/pdf",
    buffer: madeUpPdf([
      "Lisinopril 10 mg tablet",
      "Take 1 tablet by mouth daily",
      "Metformin 500 mg tablet",
      "Take 1 tablet by mouth twice daily",
    ]),
  });
  // Its two medicines are to check, one card at a time: read by the package's worker, a file of ours.
  await expect(page.locator("[data-scan-review] [data-scan-at]")).toHaveText("1 of 2", { timeout: 30_000 });
  // A CSP violation fails the test by itself (fixtures.mjs).
  expect(errors.filter((e) => e.includes("exception]"))).toEqual([]);
});
