import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { getByCss } from "../../../test/locators";
import { over, ratio, rgba, surfaceOf, textContrast } from "@caretook/ui/test";
import { renderInRouter } from "../../../test/device";
import { LogoMark } from "../brand/Logo";
import { JotIcon } from "../quick-entry/JotIcon";
import { Button, ChoiceGroup, FormTabs, UserAvatar } from "./index";

// Everything painted in `primary-content` on solid `primary` (app.css), from
// the computed colours of the real controls: text keeps 4.5:1 in every state
// of a button, an icon 3:1, in both themes.

const TEXT = 4.5;
const ICON = 3;

const devtools = () =>
  cdp() as unknown as { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> };
/** No fades: a state's colours are read the moment it starts. */
const still = () =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

const el = (selector: string) => getByCss(selector).element();

function Surfaces() {
  const [checked, setChecked] = useState(true);
  return (
    <div className="bg-base-100 flex flex-col items-start gap-4 p-4">
      <Button variant="primary" data-probe="button">
        Save
      </Button>
      {(["row", "grid"] as const).map((layout) => (
        <span key={layout} data-probe={layout}>
          <ChoiceGroup
            name={layout}
            label={`In a ${layout}`}
            layout={layout}
            options={[{ value: "a", label: "Chosen" }]}
            defaultValue="a"
          />
        </span>
      ))}
      <span data-probe="avatar">
        <UserAvatar name="Edith Example" />
      </span>
      <span className="bg-primary text-primary-content" data-probe="band">
        A band
      </span>
      <input
        type="checkbox"
        aria-label="Done"
        className="checkbox checkbox-primary"
        checked={checked}
        onChange={() => setChecked((was) => !was)}
        data-probe="checkbox"
      />
      <FormTabs label="Tabs" tabs={[{ id: "a", label: "A", panel: "A", count: 3 }]} />
      <span data-probe="logo">
        <LogoMark className="size-9" />
      </span>
      <JotIcon className="size-12" />
      <span className="bg-primary" data-probe="strip">
        <span className="bg-primary text-primary-content opacity-80" data-probe="chip">
          Pull
        </span>
      </span>
    </div>
  );
}

/** Each surface's contrast, by name, with the ratio it must keep. */
const measure = async () => {
  const measured: [name: string, contrast: number, min: number][] = [];
  const text = (name: string, selector: string) => measured.push([name, textContrast(el(selector)), TEXT]);

  const button = el('[data-probe="button"]');
  text("button at rest", '[data-probe="button"]');
  await userEvent.hover(button);
  expect(button.matches(":hover")).toBe(true);
  text("button, hover", '[data-probe="button"]');
  let pressed = 0;
  button.addEventListener("mousedown", () => {
    if (button.matches(":active")) pressed = textContrast(button);
  });
  await userEvent.click(button);
  measured.push(["button, active", pressed, TEXT]);
  await userEvent.unhover(button);
  button.blur();
  button.focus({ focusVisible: true } as FocusOptions);
  expect(button.matches(":focus-visible")).toBe(true);
  text("button, focus", '[data-probe="button"]');

  text("chosen option, row", '[data-probe="row"] .btn');
  text("chosen option, grid", '[data-probe="grid"] .btn');
  text("avatar initials", '[data-probe="avatar"] > span');
  text("primary band", '[data-probe="band"]');
  text("tab count badge", '[role="tab"] .badge');
  measured.push(["checkbox tick", textContrast(el('[data-probe="checkbox"]')), ICON]);

  const fill = (selector: string) => rgba(getComputedStyle(el(selector)).fill);
  const stroke = (node: Element) => rgba(getComputedStyle(node).stroke);
  // The knockout path is the background color on purpose (it cuts the gap where the check crosses the heart).
  for (const [i, path] of [
    ...el('[data-probe="logo"]').querySelectorAll("path:not([data-knockout])"),
  ].entries()) {
    measured.push([`logo stroke ${i + 1}`, ratio(stroke(path), fill('[data-probe="logo"] rect')), ICON]);
  }
  const disc = fill("[data-jot-icon] circle");
  // The lettering is one filled group; its paths inherit the group's fill.
  measured.push(["Jot lettering", ratio(fill("[data-jot-icon] g"), disc), ICON]);
  for (const path of el("[data-jot-icon] g").querySelectorAll("path")) {
    expect(rgba(getComputedStyle(path).fill), "a Jot letter's fill").toEqual(fill("[data-jot-icon] g"));
  }

  // The pull indicator, faded until it's pulled far enough.
  const chip = el('[data-probe="chip"]');
  const strip = surfaceOf(el('[data-probe="strip"]'));
  const [r, g, b] = rgba(getComputedStyle(chip).color);
  const faded = over([r, g, b, Number(getComputedStyle(chip).opacity)], strip);
  measured.push(["pull indicator, faded", ratio(faded, strip), ICON]);
  return measured;
};

describe.each(["light", "dark"] as const)("on solid primary in %s", (theme) => {
  test("text clears 4.5:1 in every state, and icons 3:1", async () => {
    await still();
    await renderInRouter(<Surfaces />, { theme });
    const measured = await measure();
    console.info(theme, JSON.stringify(measured.map(([name, n]) => [name, Math.round(n * 100) / 100])));
    for (const [name, contrast, min] of measured) {
      expect.soft(contrast, `${name}, ${theme}`).toBeGreaterThanOrEqual(min);
    }
  });
});
