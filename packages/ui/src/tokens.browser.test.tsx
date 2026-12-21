import type { BadgeTone } from "./badgeClass";

import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";

import { over, ratio, rgba, surfaceOf, textContrast } from "../test";
import { renderInRouter } from "../test/render";
import { Badge, Button, LINK } from "./index";

// The secondary-text tokens (theme.css) keep WCAG AA (4.5:1) on both surfaces in
// both themes, measured from the computed colours, the translucent text
// composited over its surface.
describe("text-muted and text-faint", () => {
  test.each(["light", "dark"] as const)("clear 4.5:1 on base-200 and base-100 in %s", async (theme) => {
    await renderInRouter(
      <>
        {(["bg-base-200", "bg-base-100"] as const).map((surface) => (
          <div key={surface} className={surface} data-surface={surface}>
            <p className="text-muted">Muted</p>
            <p className="text-faint">Faint</p>
          </div>
        ))}
      </>,
      { theme },
    );
    const measured: Record<string, number> = {};
    for (const surface of ["bg-base-200", "bg-base-100"]) {
      const box = document.querySelector<HTMLElement>(`[data-surface="${surface}"]`)!;
      for (const tone of ["text-muted", "text-faint"]) {
        const ratio = textContrast(box.querySelector(`.${tone}`)!);
        measured[`${tone} on ${surface}`] = Math.round(ratio * 100) / 100;
        expect(ratio, `${tone} on ${surface}, ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    console.info(theme, JSON.stringify(measured));
  });
});

const THEMES = ["light", "dark"] as const;
const SURFACES = ["bg-base-200", "bg-base-100"] as const;
test.each(THEMES)("resting field edges stand out on cards and pages in %s", async (theme) => {
  await renderInRouter(
    <>
      {SURFACES.map((surface) => (
        <div key={surface} className={surface} data-fields="">
          <input aria-label="Name" className="input" />
          <textarea aria-label="Notes" className="textarea" />
          <select aria-label="Type" className="select">
            <option>One</option>
          </select>
        </div>
      ))}
    </>,
    { theme },
  );
  for (const field of document.querySelectorAll("[data-fields] > *")) {
    const style = getComputedStyle(field);
    expect(parseFloat(style.borderTopWidth)).toBeGreaterThan(0);
    const edge = over(rgba(style.borderTopColor), surfaceOf(field));
    const surface = surfaceOf(field.parentElement!);
    expect(ratio(edge, surface), field.className).toBeGreaterThanOrEqual(3);
  }
});

const box = (sel: string) => document.querySelector<HTMLElement>(sel)!;

describe("the kit's coloured text (ui-kit-3)", () => {
  const BADGE_TONES: BadgeTone[] = ["neutral", "primary", "success", "warning", "danger", "info"];

  test.each(THEMES)("in %s a link and each Badge clear 4.5:1 on the page and a card", async (theme) => {
    await renderInRouter(
      <>
        {SURFACES.map((surface) => (
          <div key={surface} className={`${surface} p-2`} data-surface={surface}>
            <a href="#here" className={LINK} data-probe="link">
              A link
            </a>
            {BADGE_TONES.map((tone) => (
              <Badge key={tone} tone={tone} data-probe={`badge ${tone}`}>
                {tone}
              </Badge>
            ))}
          </div>
        ))}
      </>,
      { theme },
    );
    for (const surface of SURFACES) {
      for (const el of box(`[data-surface="${surface}"]`).querySelectorAll("[data-probe]")) {
        const name = el.getAttribute("data-probe")!;
        expect(textContrast(el), `${name} on ${surface}, ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

// Dark's quiet buttons rest a step lighter than a card; light keeps its fills.
describe("quiet buttons", () => {
  const onCard = async (theme: "light" | "dark") => {
    await renderInRouter(
      <>
        <div className="bg-base-100 p-2" data-surface="card">
          <Button>Log</Button>
          <Button variant="outlined">Edit</Button>
          <Button variant="outlined" aria-disabled>
            Manage
          </Button>
          <input aria-label="Name" className="input" />
        </div>
        <div className="bg-base-200" data-surface="page" />
      </>,
      { theme },
    );
    const bg = (el: Element) => rgba(getComputedStyle(el).backgroundColor);
    return {
      bg,
      card: box('[data-surface="card"]'),
      page: box('[data-surface="page"]'),
      secondary: page.getByRole("button", { name: "Log" }).element(),
      outlined: page.getByRole("button", { name: "Edit" }).element(),
      held: page.getByRole("button", { name: "Manage" }).element(),
      input: page.getByRole("textbox", { name: "Name" }).element(),
    };
  };
  // How light a colour looks: its contrast against black.
  const lightness = (colour: ReturnType<typeof rgba>) => ratio(colour, rgba("rgb(0, 0, 0)"));

  test("in dark they sit a step lighter than the card, with an edge that shows", async () => {
    const { bg, card, page: under, secondary, outlined, held, input } = await onCard("dark");
    for (const button of [secondary, outlined])
      expect(lightness(bg(button)), button.textContent).toBeGreaterThan(lightness(bg(card)));
    // An `aria-disabled` outlined button rests on the same fill.
    expect(bg(held)).toEqual(bg(outlined));
    const edge = over(rgba(getComputedStyle(outlined).borderTopColor), bg(card));
    expect(ratio(edge, bg(card))).toBeGreaterThanOrEqual(1.5);
    // The text box stays the dark well, darker than the page.
    expect(lightness(bg(input))).toBeLessThan(lightness(bg(under)));
  });

  test("in light each look keeps its own fill", async () => {
    const { bg, card, page: under, secondary, outlined, held } = await onCard("light");
    expect(bg(secondary)).toEqual(bg(under));
    expect(bg(outlined)).toEqual(bg(card));
    expect(bg(held)).toEqual(bg(card));
  });
});
