import type { Language } from "@caretook/data/language";
import type { MySettings } from "~/lib/app-shell/me";
import type { TextGroup } from "@caretook/data/i18n";

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cachedSettings, cacheSettings, forgetSettings } from "~/lib/app-shell/me";
import { chooseLanguage } from "~/lib/i18n/chooseLanguage";
import { LANGUAGE_KEY } from "~/lib/i18n/language";
import { deviceText } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../../../test/device";
import { refusal } from "../../../../../test/api";
import { TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { LanguageChoice } from "./LanguageChoice";
import * as route from "./route";

// The order of choices: each language's load and each save settles when the test says.

type Gate = { input: unknown; resolve: (value?: unknown) => void; reject: (e: Error) => void };

/** Calls that wait, each until the test settles it. */
const gates = () => {
  const calls: Gate[] = [];
  const wait = (input: unknown) =>
    new Promise<unknown>((resolve, reject) => {
      calls.push({ input, resolve, reject });
    });
  /** The nth call, once it's made. */
  const call = (n: number) => waitUntil(() => calls[n], `call ${n}`);
  return { calls, wait, call };
};

let loads: ReturnType<typeof gates>;
let saves: ReturnType<typeof gates>;
/** Every choice's outcome, as the app's own `chooseLanguage` gave it. */
let picked: (readonly [Language, string])[];

/**
 * The app's own `chooseLanguage`, Spanish text arriving when the test says: a language's load is one
 * promise per group, so a list of groups whose promises are the test's holds it.
 */
const pickLanguage: typeof chooseLanguage = async (language) => {
  const held = Object.assign([] as TextGroup[], {
    map: () => [loads.wait(language)],
  }) as readonly TextGroup[];
  const outcome = await (language === "es" ? chooseLanguage(language, held) : chooseLanguage(language));
  picked.push([language, outcome]);
  return outcome;
};

const module = {
  ...route,
  default: ({ loaderData: { userId, ...settings } }: { loaderData: { userId: string } & MySettings }) => (
    <LanguageChoice userId={userId} settings={settings} pickLanguage={pickLanguage} />
  ),
};

// The real frame: its layout follows the saved language, as in the app.
const open = async (saved: Language = "en") => {
  cacheSettings(TEST_USER.id, { language: saved });
  const device = await renderWithDevice({
    route: { path: "/app/settings/language", module },
    url: "/app/settings/language",
    frame: true,
    api: { "me.updatePreferences": (input) => saves.wait(input) },
  });
  await expectKept(saved);
  return device;
};

const radio = (language: Language) =>
  document.querySelector<HTMLInputElement>(`input[name="language"][value="${language}"]`);
const choose = async (language: Language) => userEvent.click(await found(() => radio(language)));
const expectChosen = (language: Language) => expect.poll(() => radio(language)?.checked).toBe(true);

/** The language the picker marks, the page shows, and the device and the account keep. */
const expectKept = async (language: Language) => {
  await expectChosen(language);
  await expect.poll(() => deviceText.language).toBe(language);
  await expect.poll(() => localStorage.getItem(LANGUAGE_KEY)).toBe(language);
  expect(document.cookie).toContain(`${LANGUAGE_KEY}=${language}`);
  expect(cachedSettings(TEST_USER.id).language).toBe(language);
};

const error = () => page.getByRole("alert");
const loaded: never[] = [];
const refused = () => refusal("permissions:unauthorized");
const inputs = () => saves.calls.map((c) => c.input);

beforeEach(() => {
  loads = gates();
  saves = gates();
  picked = [];
});
afterEach(() => {
  // Nothing is left waiting into the next test.
  for (const { resolve } of loads.calls) resolve(loaded);
  for (const { resolve } of saves.calls) resolve();
  forgetSettings();
  vi.restoreAllMocks();
});

test("a choice while the one before it loads: the newer is shown and saved, with no error", async () => {
  const device = await open();
  await choose("es");
  const spanish = await loads.call(0);
  await expectChosen("es");
  await choose("en");
  (await saves.call(0)).resolve();
  await expect.element(page.getByRole("status").filter({ hasText: /./ })).toBeVisible();
  spanish.resolve(loaded);
  await expect
    .poll(() => picked)
    .toEqual([
      ["en", "shown"],
      ["es", "superseded"],
    ]);
  await device.settle();
  await expectKept("en");
  expect(inputs()).toEqual([{ language: "en" }]);
  expect(error().elements()).toHaveLength(0);
});

test("a load that fails after a newer choice says nothing", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const device = await open();
  await choose("es");
  const spanish = await loads.call(0);
  await choose("en");
  (await saves.call(0)).resolve();
  spanish.reject(new TypeError("offline"));
  await expect.poll(() => picked.length).toBe(2);
  await device.settle();
  await expectKept("en");
  expect(inputs()).toEqual([{ language: "en" }]);
  expect(error().elements()).toHaveLength(0);
});

test("the only choice's load fails: nothing is saved, and the error shows", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await open();
  await choose("es");
  (await loads.call(0)).reject(new TypeError("offline"));
  await expect.element(error()).toBeVisible();
  await expectKept("en");
  expect(inputs()).toEqual([]);
});

test("the only save fails: the saved language is back, and the error shows", async () => {
  await open();
  await choose("es");
  (await loads.call(0)).resolve(loaded);
  const spanish = await saves.call(0);
  await expectKept("es");
  spanish.resolve(refused());
  await expect.element(error()).toBeVisible();
  await expectKept("en");
  // It can be tried again.
  await choose("es");
  (await loads.call(1)).resolve(loaded);
  (await saves.call(1)).resolve();
  await expect.poll(() => error().elements()).toHaveLength(0);
  await expectKept("es");
});

/** Spanish shown and being saved, then English: its save waits for Spanish's answer. */
const bothSaving = async () => {
  const device = await open();
  await choose("es");
  (await loads.call(0)).resolve(loaded);
  const spanish = await saves.call(0);
  await expectKept("es");
  await choose("en");
  await expectKept("en");
  expect(inputs()).toEqual([{ language: "es" }]);
  return { device, spanish, english: () => saves.call(1) };
};

test("a save that fails after a newer choice leaves it", async () => {
  const { device, spanish, english } = await bothSaving();
  spanish.resolve(refused());
  (await english()).resolve();
  await expect.element(page.getByRole("status").filter({ hasText: /./ })).toBeVisible();
  await expectKept("en");
  await device.settle();
  // Spanish was never put back.
  expect(picked.map(([language]) => language)).toEqual(["es", "en"]);
  expect(error().elements()).toHaveLength(0);
});

test("the older save lands and the newer fails: the older, last saved, is back", async () => {
  const { spanish, english } = await bothSaving();
  spanish.resolve();
  (await english()).resolve(refused());
  await expect.element(error()).toBeVisible();
  // The settings store is back to Spanish, which the frame follows.
  await expectKept("es");
  await expect.element(error()).toBeVisible();
});

test("both saves fail: the language saved before them is back", async () => {
  const { device, spanish, english } = await bothSaving();
  spanish.resolve(refused());
  (await english()).resolve(refused());
  await expect.element(error()).toBeVisible();
  await device.settle();
  await expectKept("en");
});

test("a choice that can't load, while the one before it saves, leaves that one on screen", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const device = await open("es");
  await choose("en");
  const english = await saves.call(0);
  await expectKept("en");
  await choose("es");
  (await loads.call(0)).reject(new TypeError("offline"));
  await expect.element(error()).toBeVisible();
  await device.settle();
  expect(picked).toEqual([
    ["en", "shown"],
    ["es", "failed"],
  ]);
  expect(deviceText.language).toBe("en");
  // Spanish, the language last saved, wasn't asked for again.
  expect(loads.calls).toHaveLength(1);
  english.resolve();
  await expectKept("en");
  expect(inputs()).toEqual([{ language: "en" }]);
});
