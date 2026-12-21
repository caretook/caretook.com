import type { MessageTone } from "./Message";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { textContrast } from "@caretook/ui/test";
import { renderInRouter } from "../../../test/device";
import { Field, LINK, Message, Notice } from "./index";
import { ComboBox } from "./combobox";

// The kit's coloured lines that its fields, messages, notices and combo box draw keep WCAG AA
// (4.5:1) in both themes (the theme's own tokens: the kit's tokens.browser.test.tsx).
const THEMES = ["light", "dark"] as const;
const SURFACES = ["bg-base-200", "bg-base-100"] as const;
const round = (n: number) => Math.round(n * 100) / 100;
const box = (sel: string) => document.querySelector<HTMLElement>(sel)!;

describe("the kit's coloured text (ui-kit-3)", () => {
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
        label="Provider"
        options={[{ id: "p1", label: "Dr. Lena Okafor" }]}
        inputValue="Dr"
        onInputChange={() => {}}
        onSelect={() => {}}
        createLabel={(text) => `Add ${text}`}
        onCreate={() => {}}
      />,
      { theme },
    );
    await userEvent.click(page.getByRole("combobox", { name: "Provider" }));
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
