import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayRead } from "~/lib/scan/displayRead";
import type { ScannedReading } from "./DisplayScan";

import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getByCss } from "../../../test/locators";
import { capture } from "../../../test/standInCapture";
import { RECENT_UNDO_TOAST_MS } from "~/lib/app-shell/recentActions";
import { dropDisplaysAside, leaveDisplaysFor } from "~/lib/scan/displayQueue";
import { useDisplaysWaiting } from "~/lib/scan/displaysWaiting";
import { DisplayScan } from "./DisplayScan";

// A place with a camera of its own (Jot's scanner) hands its photos of devices to the same queue and check, and draws
// them as rows of its own list: no second camera opens, the check goes back to the place with the photos kept, and one Save takes all.
// The reader is a stand-in whose answers the test gives. Every number is made up.

const phone = vi.hoisted(() => ({
  reads: [] as ((said: DisplayRead) => void)[],
  /** The kinds it reads, and why it reads none, where it says. */
  kinds: [] as readonly DisplayKind[],
  missing: null as "unsupported" | null,
}));
vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../test/standInCapture"));
vi.mock("~/lib/scan/displayRead", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useDisplayReads: () => phone.kinds,
  useDisplayMissing: () => phone.missing,
  readDisplay: () => new Promise<DisplayRead>((answer) => phone.reads.push(answer)),
}));

const KINDS: readonly DisplayKind[] = ["cuff", "oximeter"];
const photo = () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" });
const cuff = (values: Record<string, number>): DisplayRead => ({
  kind: "cuff",
  answers: ["a", "a"],
  named: { values, look: [] },
});
const button = (name: string | RegExp) => page.getByRole("button", { name });
const strip = () => document.querySelectorAll("[data-host-strip] [data-display-photo]").length;

const another = vi.fn();
const host = async (aside?: string) => {
  const saved: (readonly ScannedReading[])[] = [];
  const screen = await render(
    <DisplayScan
      {...(aside && { aside })}
      onAnother={another}
      save={(readings) => {
        saved.push(readings);
        return Promise.resolve({ ok: true });
      }}
    >
      {(_open, door) => (
        <div>
          <button type="button" onClick={() => door.onPhoto(photo())}>
            host photo
          </button>
          <button type="button" onClick={() => door.onCheck()}>
            host done
          </button>
          <output data-host-count="">{door.count}</output>
          {/* The place draws each photo as a row of its list: a tap opens the check, the x takes it away. */}
          <ul data-host-strip="">
            {door.rows.map((row) =>
              row.gone ? (
                <li key={row.id} data-host-gone="">
                  {row.gone.said}
                  <button type="button" onClick={row.gone.onUndo}>
                    host undo
                  </button>
                </li>
              ) : (
                <li key={row.id} data-display-photo={row.reading ? "reading" : "read"}>
                  <button type="button" onClick={() => door.onCheck()}>
                    host row {row.name}, {row.under}
                  </button>
                  <button type="button" onClick={row.onRemove}>
                    host x
                  </button>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
    </DisplayScan>,
  );
  return Object.assign(saved, { close: () => screen.unmount() });
};

const tapStrip = () =>
  page
    .getByRole("button", { name: /^host row/ })
    .first()
    .click();

beforeEach(() => {
  phone.reads = [];
  phone.kinds = KINDS;
  phone.missing = null;
  capture.reset();
  another.mockClear();
  dropDisplaysAside();
});

test("a place's own camera fills the same strip and check: no second camera, the photos kept on the way back, one Save", async () => {
  const saved = await host();
  await button("host photo").click();
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  expect(document.querySelector("[data-host-count]")?.textContent).toBe("2");
  expect(document.querySelector("[data-display-outline]")).toBeNull();
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79 }));
  phone.reads[1]?.(cuff({ systolic: 118, diastolic: 76 }));

  // The strip's own tap opens the check as the place's Done does: over the place's camera (B-3966).
  await tapStrip();
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(2);
  // Neither showed a heart rate: nothing is asked of that, and one can be added.
  expect(document.querySelector("[data-scan-to-check], [data-scan-ask]")).toBeNull();
  expect(button("Add Heart rate").elements()).toHaveLength(2);
  // Take another goes back to the place's camera, not to a second one, and nothing is dropped; the place is
  // told, to open its camera where it is down (B-3991).
  await button("Take another").click();
  expect(another).toHaveBeenCalledOnce();
  await expect.poll(() => document.querySelector("[data-scan-review]")).toBeNull();
  expect(document.querySelector("[data-display-outline]")).toBeNull();
  expect(strip()).toBe(2);

  await tapStrip();
  await button("Cancel").click();
  await expect.poll(() => document.querySelector("[data-scan-review]")).toBeNull();
  expect(strip()).toBe(2);

  await button("host done").click();
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toHaveLength(2);
  await expect.poll(strip).toBe(0);
});

test("a cuff's numbers read from a screen that showed more than one reading are asked, and only those answered are saved", async () => {
  const saved = await host();
  await button("host photo").click();
  await expect.poll(strip).toBe(1);
  phone.reads[0]?.({
    kind: "cuff",
    answers: ["121\n79\n66", "121\n79\n68"],
    named: {
      values: { systolic: 121, diastolic: 79 },
      look: ["systolic", "diastolic", "heartRate"],
    },
  });
  await tapStrip();
  // One at a time, and nothing to save before the pressure is whole.
  await expect.poll(() => document.querySelectorAll("[data-scan-ask]").length).toBe(1);
  await expect.element(button("1 to check")).toBeVisible();
  await button("121").click();
  await button("79").click();
  // The two answers differ on the third: both are there to tap, and leaving it out is a tap too.
  const offered = () =>
    [...document.querySelectorAll<HTMLElement>("[data-scan-answer]")].map((one) => one.dataset.scanAnswer);
  await expect.poll(offered).toEqual(["66", "68"]);
  await expect.element(button("Leave out")).toBeVisible();
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(1);
  // The heart rate nobody answered is left out.
  expect(saved[0]?.[0]?.readings).toEqual([{ type: "bloodPressure", systolic: 121, diastolic: 79 }]);
});

test("a cuff's numbers typed one after the other: each full number brings the next box, and none is red on the way", async () => {
  const saved = await host();
  await button("host photo").click();
  await expect.poll(strip).toBe(1);
  // Read as a cuff, and no number came: all three are typed.
  phone.reads[0]?.({ kind: "cuff", answers: ["a", "a"], named: { values: {}, look: [] } });
  await tapStrip();
  await expect.poll(() => document.querySelectorAll("[data-scan-other-box]").length).toBe(1);
  const box = (key: string) =>
    document.querySelector<HTMLInputElement>(`[data-scan-ask="0-${key}"] [data-scan-other-box]`);
  box("systolic")!.focus();
  await userEvent.keyboard("1");
  // "1" is no pressure, and may yet be one: nothing is said under it.
  expect(document.querySelector("[data-scan-ask] [aria-invalid=true]")).toBeNull();
  await userEvent.keyboard("28");
  await expect.poll(() => document.activeElement === box("diastolic")).toBe(true);
  await userEvent.keyboard("82");
  await expect.poll(() => document.activeElement === box("heartRate")).toBe(true);
  await userEvent.keyboard("67");
  await expect.poll(() => document.activeElement?.tagName).toBe("BODY");
  expect(document.querySelector("[data-scan-ask] [aria-invalid=true]")).toBeNull();
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(1);
});

test("a place that closes for a while has its photos again when it is back, and none once it closes for good (B-3986)", async () => {
  const WHOSE = "a group, a person";
  const first = await host(WHOSE);
  await button("host photo").click();
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79 }));
  // Away, as Jot is at a medicine's full form: one photo read, one still being read.
  leaveDisplaysFor(WHOSE);
  await first.close();
  phone.reads[1]?.(cuff({ systolic: 118, diastolic: 76 }));

  const back = await host(WHOSE);
  await expect.poll(strip).toBe(2);
  // Somebody else's place takes up none of them.
  await back.close();
  const other = await host("the same group, someone else");
  await expect.poll(() => document.querySelector("[data-host-count]")?.textContent).toBe("0");
  await other.close();

  // And with that they are gone: the first person's place, back again, has none.
  await host(WHOSE);
  await expect.poll(() => document.querySelector("[data-host-count]")?.textContent).toBe("0");
});

test("photos set aside are saved once the place is back, and a plain close keeps none", async () => {
  const WHOSE = "a group, a person";
  const first = await host(WHOSE);
  await button("host photo").click();
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  // The first one's low number was not read: its box waits for the person.
  phone.reads[0]?.({
    kind: "cuff",
    answers: ["a", "a"],
    named: { values: { systolic: 118 }, look: ["diastolic"] },
  });
  phone.reads[1]?.(cuff({ systolic: 121, diastolic: 79 }));
  // In the check that number is typed and the other photo taken out; then "Take another", and away.
  await button("host done").click();
  await userEvent.fill(page.getByRole("textbox").first(), "77");
  // Typed whole, its card is a line under Checked: the other is the one card left.
  await expect.poll(() => document.querySelectorAll("[data-scan-card-line]").length).toBe(1);
  await button(/^Remove/).click();
  await button("Take another").click();
  await expect.poll(strip).toBe(1);
  // One more photo, still being read when the place closes for a while; its read ends while it is away.
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  leaveDisplaysFor(WHOSE);
  await first.close();
  phone.reads[2]?.(cuff({ systolic: 124, diastolic: 81 }));

  // Back, the photo taken out stays out, and Save takes the number typed and the reading that ended meanwhile.
  const back = await host(WHOSE);
  await expect.poll(strip).toBe(2);
  await button("host done").click();
  await button(/^Save/).click();
  await expect.poll(() => back.length).toBe(1);
  const numbers = back[0]?.map(({ readings }) => readings.map((one) => JSON.stringify(one)).join(" "));
  expect(numbers).toHaveLength(2);
  expect(numbers?.[0]).toMatch(/118.*77/);
  expect(numbers?.[1]).toMatch(/124.*81/);
  await expect.poll(strip).toBe(0);
  // One more photo, and the place closed with no word that it is coming back: gone.
  await button("host photo").click();
  await expect.poll(strip).toBe(1);
  await back.close();
  await host(WHOSE);
  await expect.poll(() => document.querySelector("[data-host-count]")?.textContent).toBe("0");
});

test("a row says what was read, its x takes it out of the list and the check, and Undo brings it back", async () => {
  const saved = await host();
  await button("host photo").click();
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  // Still read: the row says so, and holds nothing of a reading yet.
  await expect.element(button(/^host row Reading/).first()).toBeVisible();
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79, heartRate: 64 }));
  phone.reads[1]?.(cuff({ systolic: 118, diastolic: 76 }));
  await expect.element(button("host row Blood pressure, 121/79 · pulse 64")).toBeVisible();
  // Read with no number in it, a row says so, never only "Photo".
  await button("host photo").click();
  phone.reads[2]?.({ kind: "oximeter", answers: ["a", "a"], named: { values: {}, look: ["spo2"] } });
  await expect.element(button(/^host row .*, Not read · /)).toBeVisible();
  await button("host x").nth(2).click();
  await expect.poll(strip).toBe(2);

  await button("host x").first().click();
  await expect.poll(strip).toBe(1);
  expect(document.querySelector("[data-host-count]")?.textContent).toBe("1");
  expect(document.querySelector("[data-host-gone]")?.textContent).toContain("Blood pressure removed");
  // Out of the list, it is out of the check too.
  await button("host done").click();
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  await button("Cancel").click();
  await button("host undo").first().click();
  await expect.poll(strip).toBe(2);
  await button("host done").click();
  await button(/^Save/).click();
  await expect.poll(() => saved[0]?.length).toBe(2);
});

test("the place still counts its last photo while the check's Undo for it stands, so it does not close under it", async () => {
  const WHOSE = "a group, a person";
  // What stands round the place (Jot's sheet) hears the count, and closes the place at none.
  const Heard = () => <output data-heard="">{useDisplaysWaiting(WHOSE)}</output>;
  const heard = () => document.querySelector("[data-heard]")?.textContent;
  await host(WHOSE);
  await render(<Heard />);
  await button("host photo").click();
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79 }));
  await expect.poll(heard).toBe("1");
  await tapStrip();
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  await button("Remove this photo").click();
  await expect.element(button("Undo")).toBeVisible();
  expect(heard()).toBe("1");
  await button("Undo").click();
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  // Taken out again and the check left: nothing waits any more.
  await button("Remove this photo").click();
  await button("Cancel").click();
  await expect.poll(heard).toBe("0");
});

test("a place closed while a row's Undo stands counts only the photos left, and that Undo's timer goes with it", async () => {
  const WHOSE = "a group, a person";
  const Heard = () => <output data-heard="">{useDisplaysWaiting(WHOSE)}</output>;
  const heard = () => document.querySelector("[data-heard]")?.textContent;
  const place = await host(WHOSE);
  await render(<Heard />);
  await button("host photo").click();
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  const set = vi.spyOn(globalThis, "setTimeout");
  const cleared = vi.spyOn(globalThis, "clearTimeout");
  try {
    await button("host x").first().click();
    await expect.poll(strip).toBe(1);
    // Its Undo stands, so the open place counts it still.
    expect(heard()).toBe("2");
    const undo = set.mock.calls.findIndex(([, ms]) => ms === RECENT_UNDO_TOAST_MS);
    const timer = set.mock.results[undo]?.value as ReturnType<typeof setTimeout> | undefined;
    expect(timer).toBeDefined();
    leaveDisplaysFor(WHOSE);
    await place.close();
    await expect.poll(heard).toBe("1");
    expect(cleared.mock.calls.map(([id]) => id)).toContain(timer);
  } finally {
    set.mockRestore();
    cleared.mockRestore();
  }
});

test("in a place's check a photo still read holds up no Save: the read ones are saved, and it stays a row", async () => {
  const saved = await host();
  await button("host photo").click();
  await button("host photo").click();
  await expect.poll(strip).toBe(2);
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79 }));
  await button("host done").click();
  await expect.poll(() => document.querySelectorAll('[data-scan-card="reading"]').length).toBe(1);
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toHaveLength(1);
  // The one still read waits in the list, and is saved by its own check once read.
  await expect.poll(strip).toBe(1);
  phone.reads[1]?.(cuff({ systolic: 118, diastolic: 76 }));
  await button("host done").click();
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(2);
  expect(saved[1]).toHaveLength(1);
  await expect.poll(strip).toBe(0);
});

test("the check as a walk's step: it says which, Skip goes on with the photos kept, and Save goes on too", async () => {
  const next = vi.fn();
  const cancel = vi.fn();
  let door: Parameters<Parameters<typeof DisplayScan>[0]["children"]>[1] | undefined;
  const saved: (readonly ScannedReading[])[] = [];
  await render(
    <DisplayScan save={(readings) => (saved.push(readings), Promise.resolve({ ok: true }))}>
      {(_open, its) => {
        door = its;
        return (
          <button type="button" onClick={() => its.onPhoto(photo())}>
            host photo
          </button>
        );
      }}
    </DisplayScan>,
  );
  await button("host photo").click();
  await expect.poll(() => door?.count).toBe(1);
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79 }));
  const walk = { step: { at: 1, of: 3 }, onNext: next, onSkip: next, onCancel: cancel };
  door?.onCheck(walk);
  await expect.poll(() => document.querySelector("[data-scan-step]")?.textContent).toBe("1 of 3");
  // A step's foot is the walk's: Cancel, Skip, Save, and no Take another.
  expect(document.querySelector("[data-scan-another]")).toBeNull();
  await button("Skip").click();
  expect(next).toHaveBeenCalledOnce();
  expect(door?.count).toBe(1);
  door?.onCheck(walk);
  await button("Cancel").click();
  expect(cancel).toHaveBeenCalledOnce();
  door?.onCheck(walk);
  await button(/^Save/).click();
  await expect.poll(() => next.mock.calls.length).toBe(2);
  expect(saved).toHaveLength(1);
});

const card = (id: number) => document.querySelector<HTMLElement>(`[data-scan-card-of="${id}"]`)!;
const boxes = (id: number) => card(id).querySelectorAll<HTMLInputElement>("[data-scan-other-box]");
const type = (id: number, key: string, value: string) =>
  userEvent.fill(getByCss(`[data-scan-ask="${id}-${key}"] [data-scan-other-box]`), value);

test("a phone that reads no device: three photos are three cards in turn, each beside its empty field, typed and saved each at its own time", async () => {
  phone.kinds = [];
  phone.missing = "unsupported";
  const saved: (readonly ScannedReading[])[] = [];
  let door: Parameters<Parameters<typeof DisplayScan>[0]["children"]>[1] | undefined;
  await render(
    <DisplayScan save={(readings) => (saved.push(readings), Promise.resolve({ ok: true }))}>
      {(_open, its) => {
        door = its;
        return null;
      }}
    </DisplayScan>,
  );
  await expect.poll(() => door).toBeDefined();
  // The words round the first one's screen named it; nothing named the others.
  door!.onPhoto(photo(), "cuff", 1_000);
  door!.onPhoto(photo(), null, 2_000);
  door!.onPhoto(photo(), "cuff", 3_000);
  await expect
    .poll(() => door!.rows.map(({ name }) => name))
    .toEqual(["Blood pressure", "Device photo", "Blood pressure"]);
  // Nobody reads them: none waits for it.
  await expect.poll(() => door!.rows.some(({ reading }) => reading)).toBe(false);
  door!.onCheck();
  await expect.poll(() => document.querySelectorAll("[data-scan-card]").length).toBe(1);
  expect(document.querySelector("[data-scan-to-check]")?.getAttribute("data-scan-to-check")).toBe("3");
  expect(
    [...document.querySelectorAll("[data-not-on-phone]")].map((one) => one.getAttribute("data-not-on-phone")),
  ).toEqual(["unsupported"]);
  expect([...boxes(0)].map(({ value }) => value)).toEqual([""]);
  // The photo opens over the whole screen, to read the numbers from.
  await page.elementLocator(card(0).querySelector<HTMLElement>("[data-scan-card-enlarge]")!).click();
  await expect.poll(() => document.querySelector("[data-scan-photo-full]")).not.toBeNull();
  await page.elementLocator(document.querySelector<HTMLElement>("[data-scan-photo-close]")!).click();

  await type(0, "systolic", "121");
  await type(0, "diastolic", "79");
  // A tap leaves the heart rate out, and the next photo's card takes the place.
  await button("Leave out").click();
  await expect.poll(() => card(1)).not.toBeNull();
  const which = [...card(1).querySelectorAll("fieldset button")].map((one) => one.textContent);
  expect(which).toEqual(["Blood pressure", "Oxygen (SpO₂)", "Temperature", "Weight"]);
  await button("Temperature").click();
  await expect.poll(() => boxes(1).length).toBe(1);
  await type(1, "temperature", "98.4");
  await button("Use this").click();
  await type(2, "systolic", "118");
  await type(2, "diastolic", "76");
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]?.map(({ at }) => at)).toEqual([1_000, 2_000, 3_000]);
  expect(saved[0]?.map(({ readings }) => readings[0]?.type)).toEqual([
    "bloodPressure",
    "temperature",
    "bloodPressure",
  ]);
  expect(phone.reads).toHaveLength(0);
});

test("a card's kind changed: the old kind's numbers go, and a kind the phone doesn't read is typed with nothing asked of it", async () => {
  phone.kinds = ["cuff"];
  const saved = await host();
  await button("host photo").click();
  await expect.poll(() => phone.reads.length).toBe(1);
  phone.reads[0]?.(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  await button("host done").click();
  await expect.element(button("Change: Blood pressure")).toBeVisible();
  await button("Change: Blood pressure").click();
  await button("Weight").click();
  await expect.element(button("Change: Weight")).toBeVisible();
  expect(phone.reads).toHaveLength(1);
  expect(card(0).textContent).not.toMatch(/121|79|66/);
  expect(boxes(0)).toHaveLength(1);
  await type(0, "weight", "151.5");
  await button("Use this").click();
  await button("lb").click();
  await button(/^Save/).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]?.[0]?.readings).toMatchObject([{ type: "weight" }]);
});
