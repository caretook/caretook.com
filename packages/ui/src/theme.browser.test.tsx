import type { Rgba } from "../test";

import { afterEach, describe, expect, onTestFinished, test } from "vitest";

import { over, ratio, rgba, surfaceOf, textContrast } from "../test";
import { renderInRouter } from "../test/render";
import { accentClass, Button } from "./index";

// The theme follows `primary` (theme.css): its dark surfaces are mixed from it.
// With the default `primary` each is the exact colour the kit was tuned with;
// with an app's own, all of them move and everything stays readable.

const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

/** Each derived token's tuned colour, by theme (`quiet-dark` is only painted in dark). */
const TUNED: Record<string, Partial<Record<Theme, string>>> = {
  "--color-base-100": { light: "oklch(100% 0 0)", dark: "oklch(30% 0.022 270)" },
  "--color-base-200": { light: "oklch(96.5% 0.007 255)", dark: "oklch(23% 0.02 270)" },
  "--color-base-300": { light: "oklch(89.5% 0.012 255)", dark: "oklch(40% 0.025 270)" },
  "--color-field-border": { light: "oklch(59% 0.02 255)", dark: "oklch(68% 0.025 270)" },
  "--color-field": { light: "oklch(94% 0.01 255)", dark: "oklch(18% 0.018 270)" },
  "--color-quiet-dark": { dark: "oklch(36% 0.024 270)" },
  "--quiet-border": { light: "oklch(89.5% 0.012 255)", dark: "oklch(50% 0.025 270)" },
  "hue-content": { light: "oklch(100% 0 0)", dark: "oklch(22% 0.02 270)" },
};

/** A box per token, painted in it. The accents' shared content colour is only a utility's, so it's read as text. */
function Tokens() {
  return Object.keys(TUNED).map((token) =>
    token === "hue-content" ? (
      <span key={token} data-token={token} className={accentClass("teal", "solid")} />
    ) : (
      <span key={token} data-token={token} style={{ background: `var(${token})` }} />
    ),
  );
}

const painted = (root: ParentNode, token: string): Rgba => {
  const style = getComputedStyle(root.querySelector(`[data-token="${token}"]`)!);
  return rgba(token === "hue-content" ? style.color : style.backgroundColor);
};

const el = (selector: string) => document.querySelector<HTMLElement>(selector)!;

describe("the default primary gives the tuned colours, pixel for pixel", () => {
  test.each(THEMES)("on a %s page, and in the other theme nested in it", async (theme) => {
    const nested = theme === "light" ? "dark" : "light";
    await renderInRouter(
      <>
        <div data-at={theme}>
          <Tokens />
        </div>
        <div data-theme={nested} data-at={nested}>
          <Tokens />
        </div>
      </>,
      { theme },
    );
    for (const at of THEMES) {
      for (const [token, tuned] of Object.entries(TUNED)) {
        if (!tuned[at]) continue;
        expect.soft(painted(el(`[data-at="${at}"]`), token), `${token}, ${at}`).toEqual(rgba(tuned[at]));
      }
    }
  });
});

/** Made-up primaries round the wheel, about as light as the default: hue and chroma. */
const PRIMARIES = [
  { hue: 20, chroma: 0.17 },
  { hue: 90, chroma: 0.09 },
  { hue: 150, chroma: 0.12 },
  { hue: 210, chroma: 0.08 },
  { hue: 330, chroma: 0.2 },
];

/** An app's own stylesheet after the kit's: the three values it sets. */
const setPrimary = ({ hue, chroma }: (typeof PRIMARIES)[number]) => {
  const sheet = document.createElement("style");
  sheet.dataset.ownPrimary = "";
  sheet.textContent = `:root, [data-theme] {
    --color-primary: light-dark(oklch(45% ${chroma} ${hue}), oklch(58% ${chroma} ${hue}));
    --color-primary-content: oklch(100% 0 0);
    --primary-ink: light-dark(oklch(44% ${chroma} ${hue}), oklch(80% ${chroma / 2} ${hue}));
  }`;
  document.head.append(sheet);
};
afterEach(() => document.querySelectorAll("[data-own-primary]").forEach((sheet) => sheet.remove()));

const TEXT = 4.5;
const EDGE = 3;

function Surfaces() {
  return (
    <>
      <Tokens />
      {(["page", "card"] as const).map((surface) => (
        <div
          key={surface}
          data-surface={surface}
          className={`p-2 ${surface === "page" ? "bg-base-200" : "bg-base-100"}`}
        >
          <p data-text="body">Body</p>
          <p data-text="muted" className="text-muted">
            Muted
          </p>
          <p data-text="faint" className="text-faint">
            Faint
          </p>
          <p data-text="ink" className="text-primary-ink">
            Ink
          </p>
          <p data-text="ink on its tint" className="bg-primary/15 text-primary-ink">
            Ink
          </p>
          <input aria-label={`On the ${surface}`} className="input" />
          {(["secondary", "outlined"] as const).map((variant) => (
            <Button key={variant} variant={variant} data-text={`${variant} button`}>
              Edit <span className="text-primary-ink">ink</span>
            </Button>
          ))}
        </div>
      ))}
      <p
        style={{ background: "var(--color-field)" }}
        className="text-primary-ink"
        data-probe="ink on a field"
      >
        Ink
      </p>
      <p className="bg-(--nav-current-fill) text-(--nav-current-ink)" data-probe="nav ink on its fill">
        Here
      </p>
      <button type="button" data-probe="focus">
        Focus
      </button>
      <div data-toast="" className="bg-(--toast-fill)">
        <p data-probe="text on a toast">Saved</p>
        <button type="button" data-probe="toast focus">
          Focus
        </button>
      </div>
    </>
  );
}

/** A control's focus ring against the surface around it. */
const ring = (control: HTMLElement) => {
  control.focus({ focusVisible: true } as FocusOptions);
  expect(control.matches(":focus-visible")).toBe(true);
  const around = surfaceOf(control.parentElement!);
  return ratio(over(rgba(getComputedStyle(control).outlineColor), around), around);
};

const measure = () => {
  const measured: [name: string, contrast: number, min: number][] = [];
  for (const surface of ["page", "card"]) {
    const box = el(`[data-surface="${surface}"]`);
    for (const node of box.querySelectorAll("[data-text]")) {
      const name = `${node.getAttribute("data-text")} on the ${surface}`;
      measured.push([name, textContrast(node), TEXT]);
      for (const ink of node.querySelectorAll("span.text-primary-ink"))
        measured.push([`ink in the ${name}`, textContrast(ink), TEXT]);
    }
    const field = box.querySelector("input")!;
    const under = surfaceOf(box);
    const edge = over(rgba(getComputedStyle(field).borderTopColor), surfaceOf(field));
    measured.push([`field edge on the ${surface}`, ratio(edge, under), EDGE]);
  }
  for (const name of ["ink on a field", "nav ink on its fill", "text on a toast"])
    measured.push([name, textContrast(el(`[data-probe="${name}"]`)), TEXT]);
  measured.push(["focus ring on the page", ring(el('[data-probe="focus"]')), EDGE]);
  measured.push(["focus ring in a toast", ring(el('[data-probe="toast focus"]')), EDGE]);
  return measured;
};

describe.each(THEMES)("in %s", (theme) => {
  test.each([null, ...PRIMARIES])("everything stays readable with primary %o", async (primary) => {
    if (primary) setPrimary(primary);
    await renderInRouter(<Surfaces />, { theme });
    const measured = measure();
    for (const [name, contrast, min] of measured)
      expect.soft(contrast, `${name}, ${theme}`).toBeGreaterThanOrEqual(min);
  });
});

test("an app's own focus ring colour replaces primary's, on a control and on a field's box", async () => {
  setPrimary(PRIMARIES[0]!);
  await renderInRouter(
    <>
      <button type="button">Focus</button>
      <label className="input">
        <input aria-label="Amount" />
      </label>
      <span data-token="--color-primary" style={{ background: "var(--color-primary)" }} />
    </>,
  );
  const outline = (focus: string, drawn = focus) => {
    el(focus).focus({ focusVisible: true } as FocusOptions);
    return rgba(getComputedStyle(el(drawn)).outlineColor);
  };
  const both = () => [outline("button"), outline(".input > input", ".input")];
  const primary = painted(document, "--color-primary");
  expect(both()).toEqual([primary, primary]);
  const sheet = document.createElement("style");
  sheet.dataset.ownPrimary = "";
  sheet.textContent = ":root, [data-theme] { --focus-ring: rgb(10, 120, 90); }";
  document.head.append(sheet);
  const own = rgba("rgb(10, 120, 90)");
  expect(both()).toEqual([own, own]);
});

/** Restyle the page as a browser without `color-mix` reads it: its `@supports` blocks gone, nested ones too. */
const dropColorMix = () => {
  const text = (rule: CSSRule): string => {
    if (rule instanceof CSSSupportsRule && rule.conditionText.includes("color-mix")) return "";
    if (!(rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule)) return rule.cssText;
    const own = rule instanceof CSSStyleRule ? rule.style.cssText : "";
    const head = rule.cssText.slice(0, rule.cssText.indexOf("{"));
    return `${head}{${own}${[...rule.cssRules].map(text).join("\n")}}`;
  };
  const sheets = [...document.styleSheets].filter((sheet) => !sheet.disabled);
  const old = document.createElement("style");
  old.textContent = sheets.flatMap((sheet) => [...sheet.cssRules].map(text)).join("\n");
  sheets.forEach((sheet) => (sheet.disabled = true));
  document.head.append(old);
  onTestFinished(() => {
    old.remove();
    sheets.forEach((sheet) => (sheet.disabled = false));
  });
};

test.each(THEMES)("without color-mix, a %s page has the tuned colours and stays readable", async (theme) => {
  dropColorMix();
  await renderInRouter(<Surfaces />, { theme });
  for (const [token, tuned] of Object.entries(TUNED))
    if (tuned[theme]) expect.soft(painted(document, token), token).toEqual(rgba(tuned[theme]));
  for (const [name, contrast, min] of measure())
    // `bg-primary/15` is a Tailwind utility, with Tailwind's own fallback.
    if (!name.includes("ink on its tint")) expect.soft(contrast, name).toBeGreaterThanOrEqual(min);
});

test.each(THEMES)("without color-mix, the current link's fill shows on a %s bar", async (theme) => {
  dropColorMix();
  await renderInRouter(
    ["--nav-current-fill", "--toast-surface", "--color-base-100", "--color-base-200"].map((token) => (
      <span key={token} data-token={token} style={{ background: `var(${token})` }} />
    )),
    { theme },
  );
  const fill = painted(document, "--nav-current-fill");
  // `--toast-surface` is a bar's surface too: `base-300` in dark.
  for (const under of ["--toast-surface", "--color-base-100", "--color-base-200"])
    expect.soft(fill, under).not.toEqual(painted(document, under));
});

test.each(PRIMARIES)("no dark surface keeps the default tint with primary %o", async (primary) => {
  setPrimary(primary);
  await renderInRouter(<Tokens />, { theme: "dark" });
  for (const [token, { dark }] of Object.entries(TUNED))
    expect.soft(painted(document, token), token).not.toEqual(rgba(dark!));
});
