// The share images: renders apps/web/public/og-default.svg (the lockup) and its
// Spanish og-default.es.svg to PNGs beside them at 1200×630, in headless Chromium through Playwright, with
// the site's typeface (apps/web/app/fonts/) so the words look as they do on
// the site, and the horizon the SVG links to (components/brand/blue-ridge.svg)
// put inline; the video page's card, og-video.svg, the same way. Run it by hand after changing any, and commit the SVGs and PNGs:
//
//   node scripts/build/share-image.mjs
//
// Nothing runs it in a build or a check. The words in each SVG match home's
// hero lockup and the alt text in that language in routes/marketing/site/meta.ts
// (site/meta.test.ts holds them together).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const WIDTH = 1200;
const HEIGHT = 630;
const file = (path) => fileURLToPath(new URL(`../../apps/web/${path}`, import.meta.url));
const font = (name) => readFileSync(file(`app/fonts/${name}`)).toString("base64");
const face = (name, style) =>
  `@font-face { font-family: "Atkinson Hyperlegible Next"; font-weight: 200 800; font-style: ${style};
    src: url("data:font/woff2;base64,${font(name)}") format("woff2"); }`;

const HORIZON = "../app/components/brand/blue-ridge.svg";
const horizon = readFileSync(file(`public/${HORIZON}`)).toString("base64");

const pageOf = (name) => {
  const card = readFileSync(file(`public/${name}.svg`), "utf8");
  if (!card.includes(`href="${HORIZON}"`)) throw new Error(`${name}.svg has no image linking to ${HORIZON}`);
  return `<!doctype html>
<meta charset="utf-8">
<style>
  ${face("AtkinsonHyperlegibleNext-Variable.woff2", "normal")}
  ${face("AtkinsonHyperlegibleNext-Italic-Variable.woff2", "italic")}
  html, body { margin: 0; }
  svg { display: block; }
</style>
${card.replace(HORIZON, `data:image/svg+xml;base64,${horizon}`)}`;
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  for (const name of ["og-default", "og-default.es", "og-video"]) {
    await page.setContent(pageOf(name));
    await page.evaluate(() => document.fonts.ready);
    const out = file(`public/${name}.png`);
    writeFileSync(out, await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } }));
    console.log(`wrote ${out}`);
  }
} finally {
  await browser.close();
}
