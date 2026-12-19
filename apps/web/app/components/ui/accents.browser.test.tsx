import type { Rgba } from "../../../test/contrast";

import { AVATAR_COLORS } from "@caretook/data/schema";
import { Heart } from "lucide-react";
import { afterEach, expect, test } from "vitest";
import { commands, page } from "vitest/browser";

import { rgba, surfaceOf } from "../../../test/contrast";
import { renderInRouter } from "../../../test/device";
import { accentClass, ACCENTS, avatarColorClass, Badge, ChipList, IconChip } from "./index";

afterEach(() => commands.colorScheme(null));

test("is decorative by default and named when given a label", async () => {
  await renderInRouter(
    <>
      <IconChip icon={Heart} accent="pink" />
      <IconChip icon={Heart} accent="pink" label="Symptom" />
    </>,
  );
  await expect.element(page.getByRole("img", { name: "Symptom" })).toBeVisible();
  expect(page.getByRole("img").all()).toHaveLength(1);
  expect(document.querySelector("[data-icon-chip]")?.getAttribute("aria-hidden")).toBe("true");
});

const THEMES = ["light", "dark"] as const;
const same = (a: Rgba, b: Rgba) => a.every((v, i) => Math.abs(v - b[i]!) <= (i === 3 ? 0.01 : 1));
const lightness = ([r, g, b]: Rgba) => r * 0.2126 + g * 0.7152 + b * 0.0722;

// A grey badge and a plain chip read like the note chip (the neutral soft
// IconChip) in dark, a step lighter than the card; light keeps daisyUI's own
// soft badge. Dark is reached by a stored theme or by the device's.
test.each([
  { name: "light", theme: "light", device: null },
  { name: "a stored dark theme", theme: "dark", device: null },
  { name: "a dark device with no stored theme", theme: undefined, device: "dark" },
] as const)("in $name a neutral Badge and a plain ChipList chip rest on the right grey", async (t) => {
  await commands.colorScheme(t.device);
  await renderInRouter(
    <div className="bg-base-100 p-2" data-card="">
      <IconChip icon={Heart} />
      <Badge>Later</Badge>
      <ChipList label="People" chips={[{ id: "p1", label: "Maria Reyes", to: null }]} />
      <span data-was="badge" className="badge badge-soft badge-neutral" />
      <span data-was="chip" className="bg-base-100" />
      <span
        data-was="note"
        style={{ background: "color-mix(in oklab, var(--color-base-content) 10%, transparent)" }}
      />
    </div>,
    { theme: t.theme },
  );
  const el = (sel: string) => document.querySelector(sel)!;
  const fill = (sel: string) => surfaceOf(el(sel));
  const edge = (sel: string) => rgba(getComputedStyle(el(sel)).borderTopColor);
  const note = fill("[data-icon-chip]");
  const badge = fill(".badge:not([data-was])");
  const chip = fill("[data-chip]");
  expect(same(note, fill('[data-was="note"]'))).toBe(true);
  if (t.name === "light") {
    expect(same(badge, fill('[data-was="badge"]'))).toBe(true);
    expect(same(edge(".badge:not([data-was])"), edge('[data-was="badge"]'))).toBe(true);
    expect(same(chip, fill('[data-was="chip"]'))).toBe(true);
  } else {
    expect(same(badge, note), `badge ${badge.join()} vs note ${note.join()}`).toBe(true);
    expect(same(chip, note), `chip ${chip.join()} vs note ${note.join()}`).toBe(true);
    expect(edge(".badge:not([data-was])")[3]).toBe(0);
    expect(lightness(note)).toBeGreaterThan(lightness(fill("[data-card]")));
  }
});

/** A computed `oklch(L C H)` colour's channels. */
const oklch = (el: Element) => {
  const match = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(getComputedStyle(el).backgroundColor);
  if (!match) throw new Error(getComputedStyle(el).backgroundColor);
  const [, l, c, h] = match.map(Number);
  return { l: l!, c: c!, h: h! };
};

// In dark, tints and avatar fills sit a notch below where they were (tints
// oklch(37% 0.06), avatars oklch(78% 0.1)) so names stay the brightest text;
// hues hold in both themes.
test("dark tints and avatar colours are dimmed with their hues unchanged", async () => {
  const fills = [
    ...ACCENTS.map((accent) => ({
      name: accent,
      cls: accentClass(accent, "soft"),
      was: { l: 0.37, c: 0.06 },
    })),
    ...AVATAR_COLORS.map((color) => ({
      name: color,
      cls: avatarColorClass(color)!,
      was: { l: 0.78, c: 0.1 },
    })),
  ];
  await renderInRouter(
    <>
      {THEMES.map((theme) => (
        <div key={theme} data-theme={theme}>
          {fills.map(({ name, cls }) => (
            <span key={name} data-fill={name} className={cls} />
          ))}
        </div>
      ))}
    </>,
  );
  const at = (theme: string, name: string) =>
    oklch(document.querySelector(`[data-theme="${theme}"] [data-fill="${name}"]`)!);
  for (const { name, was } of fills) {
    const dark = at("dark", name);
    expect(dark.h, name).toBeCloseTo(at("light", name).h, 0);
    expect(dark.l < was.l || dark.c < was.c, `${name} ${JSON.stringify(dark)}`).toBe(true);
  }
});
