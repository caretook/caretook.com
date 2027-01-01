import type { Rgba } from "../test/contrast";

import { Pill } from "lucide-react";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { over, ratio, rgba, surfaceOf, textContrast, textOf } from "../test/contrast";
import { renderInRouter } from "../test/render";
import { ACCENTS, CHOICE_TILE, ChoiceGroup, IconChip } from "./index";

// A chosen option's look (`choice-option`, theme.css; B-5197): readable, told apart by more than its colour, and
// nothing moves as it is tapped.

const LAYOUTS = ["row", "grid", "list", "scale", "five", "seven"] as const;
const OPTIONS = ["One", "Two", "Three"].map((label) => ({ value: label, label }));

const devtools = () =>
  cdp() as unknown as { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> };
const emulate = (name: string, value: string) =>
  devtools().send("Emulation.setEmulatedMedia", { features: [{ name, value }] });
afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

function Every({ disabled }: { disabled?: boolean }) {
  return (
    <div className="bg-base-100">
      {LAYOUTS.map((layout) => (
        <ChoiceGroup
          key={layout}
          name={layout}
          label={layout}
          layout={layout}
          options={OPTIONS}
          defaultValue="Two"
          disabled={disabled}
        />
      ))}
      <div role="radiogroup" aria-label="tile" data-layout="tile">
        {OPTIONS.map(({ value }) => (
          <label key={value} className={CHOICE_TILE}>
            <input
              type="radio"
              name="tile"
              value={value}
              defaultChecked={value === "Two"}
              disabled={disabled}
            />
            {value}
          </label>
        ))}
      </div>
    </div>
  );
}

const options = (layout: string) => {
  const all = [...document.querySelectorAll<HTMLElement>(`[data-layout="${layout}"] > .choice-option`)];
  const [other, chosen] = all;
  if (!other || !chosen || all.length !== 3) throw new Error(`no three options in ${layout}`);
  return { all, other, chosen };
};
const edge = (el: Element) => rgba(getComputedStyle(el).borderTopColor);
/** The chosen one's sign that is no colour: its check, or its bar. */
const sign = (el: Element) => {
  const drawn = ["::before", "::after"].map((part) => getComputedStyle(el, part));
  if (drawn.some((style) => style.maskImage.includes("svg"))) return "check";
  return getComputedStyle(el).boxShadow.includes("0px -3px 0px") ? "bar" : null;
};

describe.each(["light", "dark"] as const)("a chosen option in %s", (theme) => {
  test("has the page's ink on a soft tint, a 1px edge and a check or a bar, in every layout", async () => {
    await emulate("prefers-reduced-motion", "reduce");
    await renderInRouter(<Every />, { theme });
    const ink = rgba(getComputedStyle(document.querySelector("[data-layout]")!).color);
    for (const layout of [...LAYOUTS, "tile"]) {
      const { other, chosen } = options(layout);
      expect.soft(textContrast(chosen), layout).toBeGreaterThanOrEqual(4.5);
      expect.soft(rgba(getComputedStyle(chosen).color), layout).toEqual(ink);
      expect.soft(surfaceOf(chosen), layout).not.toEqual(surfaceOf(other));
      expect.soft(getComputedStyle(chosen).borderTopWidth, layout).toBe("1px");
      expect.soft(edge(chosen), layout).not.toEqual(edge(other));
      expect.soft(sign(chosen), layout).toBe(["row", "grid", "list"].includes(layout) ? "check" : "bar");
      expect.soft(sign(other), layout).toBeNull();
    }
    // The feelings' tiles are the number scale's.
    const look = (layout: string) =>
      Object.values(options(layout)).flatMap((el) =>
        el instanceof HTMLElement ? [surfaceOf(el), edge(el), getComputedStyle(el).fontWeight] : [],
      );
    expect(look("tile")).toEqual(look("scale"));
  });

  test("that can't be changed is dimmed, with no edge of `primary`, and still reads", async () => {
    await emulate("prefers-reduced-motion", "reduce");
    await renderInRouter(<Every disabled />, { theme });
    for (const layout of [...LAYOUTS, "tile"]) {
      const { other, chosen } = options(layout);
      expect.soft(textContrast(chosen), layout).toBeGreaterThanOrEqual(4.5);
      expect.soft(edge(chosen)[3], layout).toBe(0);
      // A step darker than the ones not chosen, in dark a step lighter.
      expect.soft(ratio(surfaceOf(chosen), surfaceOf(other)), layout).toBeGreaterThanOrEqual(1.1);
      expect.soft(sign(chosen), layout).not.toBeNull();
      // The unchosen ones are quieter, still readable, one flat fill in every layout, and take no hover or press.
      expect.soft(textContrast(other), layout).toBeGreaterThanOrEqual(3);
      expect.soft(textContrast(other), layout).toBeLessThan(textContrast(chosen));
      expect.soft(surfaceOf(other), layout).toEqual(surfaceOf(options("row").other));
      expect.soft(edge(other)[3], layout).toBe(0);
      expect.soft(getComputedStyle(other).pointerEvents, layout).toBe("none");
    }
  });

  test.each(["grid", "list"] as const)(
    "that can't be changed: a %s's dimmed icons still read",
    async (layout) => {
      const accents = [...ACCENTS, "neutral"] as const;
      await renderInRouter(
        <div className="bg-base-100">
          <ChoiceGroup
            name="icons"
            label="Icons"
            layout={layout}
            options={accents.map((accent) => ({
              value: accent,
              label: accent,
              icon: <IconChip icon={Pill} accent={accent} />,
            }))}
            value={null}
            onChange={() => {}}
            disabled
          />
        </div>,
        { theme },
      );
      const chips = [...document.querySelectorAll("[data-choice-icon] > [data-icon-chip]")];
      expect(chips).toHaveLength(accents.length);
      for (const [i, chip] of chips.entries()) {
        const circle = chip.parentElement!;
        const opacity = Number(getComputedStyle(circle).opacity);
        expect.soft(opacity, accents[i]).toBeLessThan(1);
        // The glyph and its circle fade together into the option's own fill.
        const box = surfaceOf(circle.parentElement!);
        const dimmed = ([r, g, b]: Rgba) => over([r, g, b, opacity], box);
        const contrast = ratio(dimmed(textOf(chip)), dimmed(surfaceOf(chip)));
        expect.soft(contrast, accents[i]).toBeGreaterThanOrEqual(3);
      }
    },
  );
});

test("a tap moves nothing in a joined row, and its words stay centred", async () => {
  await renderInRouter(<ChoiceGroup name="row" label="Dose" options={OPTIONS} defaultValue="One" />);
  const { all, chosen } = options("row");
  const places = () => all.map((el) => [el.getBoundingClientRect().left, el.getBoundingClientRect().width]);
  const before = places();
  await userEvent.click(chosen);
  expect((chosen as HTMLInputElement).checked).toBe(true);
  expect(places()).toEqual(before);
  for (const el of all) {
    const { paddingLeft, paddingRight } = getComputedStyle(el);
    expect(paddingLeft).toBe(paddingRight);
  }
  // The check ends 4px or more before the words.
  const check = getComputedStyle(chosen, "::before");
  const end = parseFloat(check.left) + parseFloat(check.width);
  expect(parseFloat(getComputedStyle(chosen).paddingLeft) - end).toBeGreaterThanOrEqual(4);
});

test("a large row stacks all its options once they don't fit on one line, and only then", async () => {
  const statuses = ["Given", "Skipped", "Refused"].map((label) => ({ value: label, label }));
  await renderInRouter(
    <div data-room="" style={{ width: 288 }}>
      <ChoiceGroup name="row" label="Status" size="lg" options={statuses} defaultValue="Given" />
    </div>,
  );
  const { all, chosen } = options("row");
  const boxes = () => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  const lines = () => new Set(boxes().map(({ top }) => top)).size;
  expect(lines()).toBe(3);
  const before = boxes();
  for (const { width, height } of before) {
    expect(width).toBeCloseTo(288, 0);
    expect(height).toBeCloseTo(48, 0);
  }
  await userEvent.click(chosen);
  expect((chosen as HTMLInputElement).checked).toBe(true);
  expect(boxes()).toEqual(before);
  // The phone turned on its side, then upright again.
  const room = document.querySelector<HTMLElement>("[data-room]")!;
  room.style.width = "600px";
  await expect.poll(lines).toBe(1);
  room.style.width = "288px";
  await expect.poll(lines).toBe(3);
});

test("a tap changes no box's size in a list, on a narrow phone and with a long name", async () => {
  const names = ["Acetaminophen (Tylenol) 500 mg", "Budesonide and formoterol fumarate dihydrate inhaler"];
  await renderInRouter(
    <ChoiceGroup
      name="list"
      label="Medication"
      layout="list"
      options={[...names, "Other"].map((label) => ({ value: label, label }))}
      defaultValue={names[0]!}
    />,
    { width: 320 },
  );
  const { all, chosen } = options("list");
  const sizes = () => all.map((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]);
  const before = sizes();
  await userEvent.click(chosen);
  expect(chosen.querySelector("input")?.checked).toBe(true);
  expect(sizes()).toEqual(before);
});

test("a tap changes no small tile's size, its words bold then and close to the edges", async () => {
  // Beside a word, the least a tile of seven has to give at 320px.
  const days = ["Mon", "Wed", "Thu"].map((label) => ({ value: label, label }));
  await renderInRouter(
    <ChoiceGroup name="seven" label="Day" layout="seven" options={days} defaultValue="Mon" />,
    { width: 320 },
  );
  const { all, chosen } = options("seven");
  const sizes = () => all.map((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]);
  const before = sizes();
  await userEvent.click(chosen);
  await expect.poll(() => getComputedStyle(chosen).fontWeight).toBe("700");
  expect(sizes()).toEqual(before);
  // The tile keeps its width whatever its word needs, so the bold word's own is measured.
  const word = document.createRange();
  word.selectNodeContents(chosen.querySelector("[data-choice-text]")!);
  const [text, tile] = [word.getBoundingClientRect(), chosen.getBoundingClientRect()];
  expect(text.width).toBeGreaterThan(0);
  expect(text.left).toBeGreaterThanOrEqual(tile.left);
  expect(text.right).toBeLessThanOrEqual(tile.right);
  // Focus from the keys has the kit's own ring.
  await userEvent.keyboard("{ArrowRight}");
  const ring = getComputedStyle(all[2]!);
  expect(ring.outlineStyle).toBe("solid");
  expect(rgba(ring.outlineColor)).toEqual(
    rgba(getComputedStyle(document.documentElement).getPropertyValue("--color-primary")),
  );
});

test("in forced colors the chosen one takes the system's own", async () => {
  await emulate("forced-colors", "active");
  await renderInRouter(<Every />);
  for (const layout of LAYOUTS) {
    const { other, chosen } = options(layout);
    expect.soft(surfaceOf(chosen), layout).not.toEqual(surfaceOf(other));
  }
});
