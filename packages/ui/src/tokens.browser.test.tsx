import type { BadgeTone } from "./badgeClass";
import type { MessageTone } from "./Message";

import { Pin } from "lucide-react";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { over, ratio, rgba, surfaceOf, textContrast } from "../test";
import { renderInRouter } from "../test/render";
import { Badge, Button, ChipGroup, Field, IconButton, LINK, Message, Notice } from "./index";
import { ComboBox } from "./combobox";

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

// A toggle that is on, and the current chip, stand out from the surface and from the ones that are off.
test.each(THEMES)("a pressed button and a picked chip show in %s", async (theme) => {
  await renderInRouter(
    <>
      {SURFACES.map((surface) => (
        <div key={surface} className={`${surface} p-2`} data-surface={surface}>
          {[true, false].map((pressed) => (
            <IconButton
              key={String(pressed)}
              label={pressed ? "Bold" : "Italic"}
              icon={Pin}
              pressed={pressed}
              onPress={() => {}}
            />
          ))}
          <ChipGroup
            label="Days"
            actions={[true, false].map((pressed) => ({
              id: String(pressed),
              label: pressed ? "Picked" : "Other",
              pressed,
              onPress: () => {},
            }))}
          />
        </div>
      ))}
    </>,
    { theme },
  );
  for (const surface of SURFACES) {
    const buttons = [...box(`[data-surface="${surface}"]`).querySelectorAll("button")];
    const fills = (on: boolean) =>
      buttons.filter((b) => b.getAttribute("aria-pressed") === String(on)).map((b) => surfaceOf(b));
    expect(fills(true)).toHaveLength(2);
    for (const fill of fills(true)) {
      expect(ratio(fill, surfaceOf(box(`[data-surface="${surface}"]`))), surface).toBeGreaterThanOrEqual(3);
      for (const off of fills(false)) expect(ratio(fill, off), surface).toBeGreaterThanOrEqual(3);
    }
    for (const on of buttons.filter((b) => b.getAttribute("aria-pressed") === "true"))
      expect(textContrast(on), surface).toBeGreaterThanOrEqual(4.5);
  }
});

const round = (n: number) => Math.round(n * 100) / 100;

describe("the kit's coloured text in its fields, messages and combo box (ui-kit-3)", () => {
  const MESSAGE_TONES: MessageTone[] = ["error", "success", "warning", "info"];

  test.each(THEMES)(
    "in %s a link, a field's error and warning and each Message clear 4.5:1 on the page and a card",
    async (theme) => {
      await renderInRouter(
        <>
          {SURFACES.map((surface) => (
            <div key={surface} className={`${surface} p-2`} data-surface={surface}>
              <a href="#here" className={LINK} data-probe="link">
                A link
              </a>
              <Field kind="input" label="With an error" error="Needs a name">
                {(control) => <input {...control} />}
              </Field>
              <Field kind="input" label="With a warning" warning="That date is in the past">
                {(control) => <input {...control} />}
              </Field>
              {MESSAGE_TONES.map((tone) => (
                <Message key={tone} tone={tone} data-probe={`message ${tone}`}>
                  Saved
                </Message>
              ))}
            </div>
          ))}
        </>,
        { theme },
      );
      const measured: Record<string, number> = {};
      for (const surface of SURFACES) {
        const within = box(`[data-surface="${surface}"]`);
        const probes: [string, Element][] = [
          ...[...within.querySelectorAll("[data-probe]")].map(
            (el) => [el.getAttribute("data-probe")!, el] as [string, Element],
          ),
          ["field error", [...within.querySelectorAll("p")].find((p) => p.textContent === "Needs a name")!],
          [
            "field warning",
            [...within.querySelectorAll("p")].find((p) => p.textContent === "That date is in the past")!,
          ],
        ];
        for (const [name, el] of probes) {
          const contrast = textContrast(el);
          measured[`${name} on ${surface}`] = round(contrast);
          expect(contrast, `${name} on ${surface}, ${theme}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      console.info(theme, JSON.stringify(measured));
    },
  );

  test.each(THEMES)(
    "in %s each Notice's words, links and muted line clear 4.5:1 on its tint",
    async (theme) => {
      await renderInRouter(
        <>
          {MESSAGE_TONES.map((tone) => (
            <Notice key={tone} tone={tone}>
              <p data-probe={`${tone} words`}>Saved</p>
              <a href="#here" className="link" data-probe={`${tone} plain link`}>
                A link
              </a>
              <a href="#here" className={LINK} data-probe={`${tone} LINK`}>
                A link
              </a>
              <p className="text-muted" data-probe={`${tone} muted`}>
                By Sam
              </p>
            </Notice>
          ))}
        </>,
        { theme },
      );
      const measured: Record<string, number> = {};
      for (const el of document.querySelectorAll("[data-probe]")) {
        const name = el.getAttribute("data-probe")!;
        const contrast = textContrast(el);
        measured[name] = round(contrast);
        expect.soft(contrast, `${name}, ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
      console.info(theme, JSON.stringify(measured));
    },
  );

  test.each(THEMES)("in %s a ComboBox's Create row clears 4.5:1, plain and highlighted", async (theme) => {
    await renderInRouter(
      <ComboBox
        label="Contact"
        options={[{ id: "p1", label: "Dr. Lena Okafor" }]}
        inputValue="Dr"
        onInputChange={() => {}}
        onSelect={() => {}}
        createLabel={(text) => `Add ${text}`}
        onCreate={() => {}}
      />,
      { theme },
    );
    await userEvent.click(page.getByRole("combobox", { name: "Contact" }));
    const row = page.getByRole("option", { name: "Add Dr" });
    await expect.element(row).toBeVisible();
    expect(row.element().hasAttribute("data-focused")).toBe(false);
    const plain = textContrast(row.element());
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(row).toHaveAttribute("data-focused");
    const highlighted = textContrast(row.element());
    console.info(theme, JSON.stringify({ plain: round(plain), highlighted: round(highlighted) }));
    expect.soft(plain, `plain, ${theme}`).toBeGreaterThanOrEqual(4.5);
    expect.soft(highlighted, `highlighted, ${theme}`).toBeGreaterThanOrEqual(4.5);
  });
});
