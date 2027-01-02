import type { DeviceOptions, DeviceRoute } from "../../../test/device";

import { jot as jotText } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { applyLanguage } from "~/lib/i18n/language";
import spanish from "../../../../../packages/data/src/i18n/es/jot";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { capture, dictation as phone, onPhone } from "../../../test/standInCapture";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { chooseEasyMode } from "../../routes/app/groups/timeline/timelineWorld";

// The box's own microphone, with the phone stood in for: where the button shows, a take from tap to the words
// in the box, the questions about a heard line, and that nothing is saved by voice. Everything said is made up.

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: {
    get: () => Promise.reject(new Error("Item with given key does not exist")),
    keys: () => Promise.resolve({ value: [] }),
  },
}));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

/** A phone whose keyboard has a microphone: the hint about it would show. */
const keyboardDictates = () => {
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query === "(pointer: coarse)" ? { ...media(query), matches: true } : media(query),
  );
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
};

const words = jotText.text.heard;
const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline }];
const GROUP = [
  fx.medication({ name: "Metformin" }),
  fx.medication({ name: "Lisinopril" }),
  fx.provider({ name: "Dr. Sandra Lee" }),
];
const open = (options: Partial<DeviceOptions> = {}, platform: "ios" | "android" = "ios") => {
  onPhone(platform);
  keyboardDictates();
  return renderWithDevice({
    route: ROUTES,
    url: appUrls.timeline(TEST_GROUP.id),
    fixtures: GROUP,
    ...options,
  });
};

const box = () => page.getByRole("textbox", { name: jotText.text.box.label });
const value = () => (box().query() as HTMLTextAreaElement | null)?.value;
const speak = () => page.getByRole("button", { name: words.speak, exact: true });
const stop = () => page.getByRole("button", { name: words.stop, exact: true });
const button = (name: string) => page.getByRole("button", { name, exact: true });
const doubts = () =>
  [...document.querySelectorAll<HTMLElement>("[data-quick-doubt]")].map((d) => d.dataset.quickDoubt);
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const rules = () => document.querySelector("[data-quick-entry] p.sr-only")?.textContent ?? "";
/** One take: tap, the phone hears `text`, tap Stop. */
const say = async (text: string, floor = -44) => {
  phone.says = { text, floor };
  await userEvent.click(speak());
  await userEvent.click(stop());
  await expect.element(speak()).toBeVisible();
};
const clear = async () => {
  await userEvent.click(button(jotText.text.box.clear));
  await expect.poll(value).toBe("");
};
const ENTRIES = "SELECT id FROM timeline_entry";

afterEach(async () => {
  phone.reset();
  capture.reset();
  vi.restoreAllMocks();
  clearFlagOverrides();
  await applyLanguage("en");
});

describe("Jot's microphone", () => {
  test("shows only on a phone that can listen, with the flag on, in a language it hears", async () => {
    phone.can = false;
    await open();
    await expect.element(box()).toBeVisible();
    expect(speak().query()).toBeNull();
    // Without it, the keyboard's microphone is pointed at.
    expect(rules()).toContain(jotText.text.box.dictationHint);
    await cleanup();

    phone.can = true;
    setFlagOverride("jotMic", false);
    await open();
    await expect.element(box()).toBeVisible();
    expect(speak().query()).toBeNull();
    await cleanup();
    clearFlagOverrides();

    await open();
    await expect.element(speak()).toBeVisible();
    expect(rules()).not.toContain(jotText.text.box.dictationHint);
    await cleanup();

    // Android has its own flag: the iPhone's switches nothing there.
    setFlagOverride("jotMicAndroid", false);
    await open({}, "android");
    await expect.element(box()).toBeVisible();
    expect(speak().query()).toBeNull();
    await cleanup();
    clearFlagOverrides();
    setFlagOverride("jotMic", false);
    await open({}, "android");
    await expect.element(speak()).toBeVisible();
  });

  test("a take: the words so far stay out of the box, Stop writes the take's own after what is typed, and only Save saves", async () => {
    const device = await open();
    await expect.element(speak()).toBeVisible();
    await userEvent.fill(box(), "Walked to the park");
    phone.says = { text: "Took her met for men", floor: -44 };
    await userEvent.click(speak());
    await expect.element(stop()).toBeVisible();
    // The group's medicines as its list has them, then its providers.
    expect(phone.names.at(-1)).toEqual(["Lisinopril", "Metformin", "Dr. Sandra"]);
    phone.preview("Took her met for a");
    const preview = await found(() => document.querySelector("[data-quick-heard-preview]"));
    expect(preview.textContent).toBe("Took her met for a");
    expect(value()).toBe("Walked to the park");
    expect(cards()).toHaveLength(1);

    await userEvent.click(stop());
    await expect.poll(value).toBe("Walked to the park\nTook her met for men");
    expect(document.querySelector("[data-quick-heard-preview]")).toBeNull();

    // Words that sound like one of the group's medicines are asked about; the answer mends the line.
    await expect.poll(doubts).toEqual(["otherMedicine"]);
    await userEvent.click(button(words.yes.replace("{{name}}", "Metformin")));
    await expect.poll(value).toBe("Walked to the park\nTook her Metformin");
    await waitUntil(() => cards().some((card) => card.dataset.quickCard === "dose"), "the dose's card");
    expect(cards().find((card) => card.dataset.quickCard === "dose")?.textContent).toContain("Metformin");
    expect(doubts()).toEqual([]);
    expect(await device.query(ENTRIES)).toEqual([]);

    await userEvent.click(page.getByRole("button", { name: /^Save/ }));
    await expect.poll(() => device.query(ENTRIES)).toHaveLength(2);
    await expect.poll(value).toBe("");
  });

  test("a heard line's questions: a name a little off, a dose with no medicine, a loud room; typed words are never asked about", async () => {
    await open({ fixtures: [...GROUP, fx.medication({ name: "Digoxin 125 mcg" })] });
    await expect.element(speak()).toBeVisible();
    await say("Gave metforman at 8");
    await expect.poll(doubts).toEqual(["otherMedicine"]);
    await userEvent.click(button(words.keep.replace("{{heard}}", "metforman")));
    await expect.poll(doubts).toEqual([]);
    expect(value()).toBe("Gave metforman at 8");
    await clear();

    await say("Gave 500 mg at 8", -20);
    await expect.poll(doubts).toEqual(["noMedicine"]);
    await expect.element(page.getByText(words.loud)).toBeVisible();
    await userEvent.click(button("Lisinopril"));
    await expect.poll(value).toBe("Gave 500 mg at 8 Lisinopril");
    await expect.poll(doubts).toEqual([]);
    await clear();
    // A dose with no medicine is asked about though another line names one.
    await say("Gave metformin at 8");
    await say("Gave 10 mg at 12");
    await expect.poll(doubts).toEqual(["noMedicine"]);
    await userEvent.click(button("Lisinopril"));
    await expect.poll(value).toBe("Gave metformin at 8\nGave 10 mg at 12 Lisinopril");
    await clear();
    // With a later line in the box, the name still joins the dose's own.
    await say("Gave 500 mg at 8");
    await say("todo: buy groceries");
    await expect.poll(doubts).toEqual(["noMedicine"]);
    await userEvent.click(button("Lisinopril"));
    await expect.poll(value).toBe("Gave 500 mg at 8 Lisinopril\ntodo: buy groceries");
    await clear();
    expect(page.getByText(words.loud).query()).toBeNull();

    // A medicine the group doesn't have is said to be none of theirs, and no other is offered for it.
    await say("Gave her Tylenol at eight");
    await expect.element(page.getByText(words.notOurs.replace("{{heard}}", "Tylenol"))).toBeVisible();
    expect(doubts()).toEqual(["otherMedicine"]);
    expect(button("Lisinopril").query()).toBeNull();
    await clear();
    // A brand of one they have isn't said to be none of theirs: nothing is asked. The cut-off end shows it was read.
    for (const brand of ["Zestril", "Lanoxin"]) {
      await say(`Gave her ${brand} at`);
      await expect.poll(doubts).toEqual(["cutOff"]);
      await clear();
    }

    // Beside one of theirs too, and its note keeps the words both were said with.
    await say("She took her metformin and Tylenol with breakfast");
    await expect.element(page.getByText(words.notOurs.replace("{{heard}}", "Tylenol"))).toBeVisible();
    expect(cards().map((card) => card.dataset.quickCard)).toEqual(["dose", "note"]);
    expect(cards()[1]?.textContent).toContain("She took Tylenol with breakfast");
    await clear();

    // A half said after a reading: the answer writes it into the number, and there is no keeping it unread.
    await say("She weighs 172 and a half");
    await expect.poll(doubts).toEqual(["half"]);
    expect(button(words.keep.replace("{{heard}}", "172 and a half")).query()).toBeNull();
    await userEvent.click(button(words.yes.replace("{{name}}", "172.5")));
    await expect.poll(value).toBe("She weighs 172.5");
    await expect.poll(doubts).toEqual([]);
    await clear();

    await userEvent.fill(box(), "Took her met for men");
    await waitUntil(() => cards().length > 0, "the typed line's card");
    expect(doubts()).toEqual([]);
    // Nor once a take lands under them: only the heard line is asked about.
    await say("Gave metforman at 9");
    await expect.poll(doubts).toEqual(["otherMedicine"]);
    expect(document.querySelector("[data-quick-doubt]")?.textContent).toContain("metforman");
  });

  test.each([
    ["the usual view", false],
    ["the easy view", true],
  ])(
    "in Spanish, which Jot doesn't read, in %s: the phone listens in Spanish, and the words save as one plain note, nothing asked",
    async (_, easy) => {
      await applyLanguage("es");
      if (easy) chooseEasyMode();
      const device = await open();
      const mic = (state: string) =>
        found(() => document.querySelector<HTMLElement>(`[data-quick-mic="${state}"]`));
      const field = await found(() =>
        document.querySelector<HTMLTextAreaElement>("[data-quick-entry] textarea"),
      );
      expect(!!document.querySelector("[data-easy-timeline]")).toBe(easy);
      const shown = () => document.querySelector("[data-quick-entry]")?.textContent;
      await mic("idle");
      // The help speaks of this microphone, never the keyboard's.
      expect(shown()).toContain(spanish.text.plainBox.helpSpoken);
      expect(shown()).not.toContain(spanish.text.box.dictationHint);
      const said = "Mamá tomó la metformina a las ocho, presión 130 sobre 85";
      phone.says = { text: said, floor: -44 };
      await userEvent.click(await mic("idle"));
      await userEvent.click(await mic("listening"));
      await expect.poll(() => field.value).toBe(said);
      expect(phone.languages).toEqual(["es"]);
      expect(doubts()).toEqual([]);
      expect(cards()).toEqual([]);
      expect(await device.query(ENTRIES)).toEqual([]);

      await userEvent.click(
        await found(() => document.querySelector("[data-quick-entry] button[type=submit]")),
      );
      await expect
        .poll(() => device.query("SELECT kind, title FROM timeline_entry"))
        .toEqual([{ kind: "note", title: said }]);
    },
  );

  test("a refusal says so and offers the phone's settings; a take the phone ends puts the button back; closing the box ends a take", async () => {
    await open();
    await expect.element(speak()).toBeVisible();
    phone.refuses = "denied";
    await userEvent.click(speak());
    await expect.element(page.getByText(words.denied)).toBeVisible();
    await userEvent.click(button(words.settings));
    expect(capture.settingsOpened).toBe(1);
    phone.refuses = null;
    // Typing instead is another way taken: the line goes.
    await userEvent.fill(box(), "Gave");
    await expect.poll(() => page.getByText(words.denied).query()).toBeNull();
    await clear();

    // The app was left mid-take: the box is as it was.
    await userEvent.click(speak());
    await expect.element(stop()).toBeVisible();
    expect(page.getByText(words.denied).query()).toBeNull();
    phone.end({ why: "left" });
    await expect.element(speak()).toBeVisible();
    expect(value()).toBe("");

    // The phone's time limit: what was heard lands as after Stop.
    await userEvent.click(speak());
    await expect.element(stop()).toBeVisible();
    phone.end({ text: "Gave metformin", floor: -44 });
    await expect.poll(value).toBe("Gave metformin");
    await expect.element(speak()).toBeVisible();
    await clear();

    // An earlier take's late words, come while a later one listens: they neither land nor end it.
    await userEvent.click(speak());
    await expect.element(stop()).toBeVisible();
    const present = phone.open;
    expect(present).not.toBeNull();
    phone.end({ text: "old words", floor: -44 }, "an earlier take");
    phone.preview("old words", "an earlier take");
    expect(value()).toBe("");
    expect(document.querySelector("[data-quick-heard-preview]")).toBeNull();
    await expect.element(stop()).toBeVisible();
    expect(phone.open).toBe(present);
    phone.says = { text: "Gave lisinopril", floor: -44 };
    await userEvent.click(stop());
    await expect.poll(value).toBe("Gave lisinopril");
    expect(phone.open).toBeNull();
    await clear();

    await userEvent.click(speak());
    await expect.element(stop()).toBeVisible();
    expect(phone.cancelled).toBe(0);
    expect(phone.open).not.toBeNull();
    await cleanup();
    expect(phone.cancelled).toBe(1);
    expect(phone.open).toBeNull();
  });

  test("a start still waiting on the phone: closing the box gives it up there, and no microphone opens", async () => {
    await open();
    let ready = () => {};
    const waits = new Promise<void>((resolve) => (ready = resolve));
    phone.ready = waits;
    await userEvent.click(speak());
    await expect.element(page.getByText(words.starting)).toBeVisible();
    await cleanup();
    await expect.poll(() => phone.cancelled).toBe(1);
    // The phone's start, which waited on the same promise first, has answered by the time this does.
    ready();
    await waits;
    await Promise.resolve();
    expect(phone.open).toBeNull();
  });

  test("speech files that aren't on the phone yet: it says to try again in a minute", async () => {
    await open();
    phone.refuses = "unready";
    await userEvent.click(speak());
    await expect.element(page.getByText(words.unready)).toBeVisible();
    await expect.element(speak()).toBeEnabled();
  });

  test("opening the scan, which covers the box, ends a take and keeps nothing", async () => {
    setFlagOverride("listScan", true);
    await open();
    await userEvent.click(speak());
    await expect.element(stop()).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Scan a label, a list or a report" }));
    await expect.poll(() => phone.cancelled).toBe(1);
    expect(phone.open).toBeNull();
    await found(() => document.querySelector("[data-scan-screen]"));
  });

  test("an Easy helper, who may log and add nothing else, has the button", async () => {
    await open({ role: "easy_helper" });
    await expect.element(speak()).toBeVisible();
  });
});
