import type { Fixture } from "../../../../../test/fixtures";
import type { DoseRow } from "./medicationWorld";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fixClock, found } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, medicationPass, pgJson, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { deviceZone } from "../../../../../test/zone";
import { clearUndo } from "~/lib/medications/passUndo";
import { HOLD_MS } from "~/lib/core/useHold";
import { asNeededGivenThen, passStateText, passTimingText, scheduleZoneNote } from "@caretook/data/schema";
import { clockText, zonedInstant } from "@caretook/data/domain";
import { medications } from "@caretook/data/i18n";
import { activeWords } from "~/lib/i18n/useWords";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { messageText } from "~/lib/i18n/errorText";
import {
  clockAt,
  clockMoment,
  DOSES_SQL,
  EVENING,
  MORNING,
  SCHEDULE,
  MEDICATION_ROUTES,
  menuItem,
  OPEN_DIALOG,
  plain,
  dialogButton,
  CLOCK,
} from "./medicationWorld";

// Today on the Schedule tab (medications.mjs's Today, pass
// slot and Given all steps), on a fixed clock: 10:00 on Wednesday Jun 9 2027 in
// the recipient's zone (Los Angeles, whichever zone the device runs in), so her
// slots read as the clock does. Times of their
// own and passes a few minutes back are due; one tap logs Given, the ⋯ marks
// Skipped or Refused with a note, an as-needed medication past its maximum
// asks first; Given all logs a pass's open medications in one round. Every
// log offers Undo as a toast ("Donepezil logged · Undo"), never an inline
// line (B-697); a refused log shows its error, no toast. A dose from another device shows who logged it; a viewer gets the
// states without controls. The device never connects, so every write here is
// the offline one too (it's queued). What's due is dueDoses.test.ts's and
// duePasses.test.ts's; a round's upload is syncMedications.int.test.ts's.

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });

/** The recipient in Los Angeles, whichever zone the device is in: `CLOCK` and `clockAt` are her 10:00. */
const RECIPIENT_HERE = fx.recipient({ timeZone: TEST_TIME_ZONE });

/** Donepezil at two times of its own, both due (6 and 3 minutes back). */
const T1 = clockAt(-6);
const T2 = clockAt(-3);
const DONEPEZIL = fx.medication({
  name: "Donepezil",
  strength: "5 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ time: T1 }, { time: T2 }] },
});
/** As needed, at most once a day. */
const ONDANSETRON = fx.medication({
  name: "Ondansetron",
  strength: "4 mg",
  dose: "1 tablet",
  schedule: { type: "asNeeded", maxPerDay: 1 },
});

/** Two passes, 7 and 4 minutes back: three medications in the first (one with its own amount), one in the second. */
const R1 = clockAt(-7);
const ROUNDS = medicationPass({ name: "Rounds", time: R1, sortOrder: 0 });
const ROUND_2 = medicationPass({ name: "Round 2", time: clockAt(-4), sortOrder: 1 });
const inPass = (name: string, passId: string, amount?: string) =>
  fx.medication({
    name,
    strength: "5 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots: [{ passId, ...(amount && { amount }) }] },
  });
const XA = inPass("Xa", ROUNDS.id, "2 tablets");
const YB = inPass("Yb", ROUNDS.id);
const ZC = inPass("Zc", ROUNDS.id);
const WD = inPass("Wd", ROUND_2.id);

const TODAY = () => document.querySelector<HTMLElement>("main [data-today]");
const slot = (medicationId: string, time: string, root = TODAY()) =>
  root?.querySelector<HTMLElement>(`[data-slot="${medicationId}@${time}"]`) ?? null;
const slotState = (medicationId: string, time: string, root = TODAY()) =>
  slot(medicationId, time, root)?.querySelector<HTMLElement>("[data-slot-state]")?.dataset.slotState ?? null;
const card = (passId: string) => TODAY()?.querySelector<HTMLElement>(`[data-pass="pass:${passId}"]`) ?? null;
const cardState = (passId: string) => card(passId)?.dataset.passState ?? null;
/** The Undo toast, by its message ("Rounds logged"). The pointer stays off it (hover pauses its time). */
const undoToast = (message: string) => page.getByRole("alertdialog", { name: message });
const TOAST = () => document.querySelector<HTMLElement>("[data-undo-toast]");
/** Undo from its toast. */
const undo = async (message: string) =>
  userEvent.click(undoToast(message).getByRole("button", { name: "Undo" }));

/** The list with Today on it (`useDueDoses` answers a moment after the first paint). */
const open = async (fixtures: Fixture[], role: "owner" | "caretaker" | "viewer" = "caretaker") => {
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: SCHEDULE,
    role,
    fixtures: [SAM, RECIPIENT_HERE, fixtures],
  });
  await expect.poll(() => TODAY()?.querySelector("[data-slot], [data-as-needed]")).toBeTruthy();
  return device;
};

const doses = async (device: { query: <T>(sql: string) => Promise<T[]> }) => device.query<DoseRow>(DOSES_SQL);

/** Open a slot's ⋯, choose Skipped… or Refused…, type a note and confirm. */
const mark = async (row: HTMLElement, item: "Skipped…" | "Refused…", note: string) => {
  await userEvent.click(await found(() => row.querySelector('[aria-label^="More for"]')));
  await expect.poll(() => menuItem(item)).toBeTruthy();
  await userEvent.click(await found(() => menuItem(item)));
  await expect.poll(() => OPEN_DIALOG()?.querySelector("textarea")).toBeTruthy();
  await userEvent.type(await found(() => OPEN_DIALOG()?.querySelector("textarea")), note);
  await userEvent.click(
    await found(() => dialogButton(item === "Skipped…" ? "Mark skipped" : "Mark refused")),
  );
};

const expand = async (passId: string) => {
  const button = card(passId)!.querySelector<HTMLElement>("[data-pass-expand]")!;
  if (button.getAttribute("aria-expanded") !== "true") await userEvent.click(button);
  await expect.poll(() => button.getAttribute("aria-expanded")).toBe("true");
};

beforeEach(() => {
  fixClock(CLOCK);
});
afterEach(() => {
  clearUndo();
  vi.useRealTimers();
});

describe("nothing scheduled", () => {
  const NOTHING = textOf(medications)("schedule.nothingToday");
  const says = () => TODAY()?.textContent?.includes(NOTHING) ?? false;

  test.each(["caretaker", "viewer"] as const)("a %s with no medications is told so", async (role) => {
    await renderWithDevice({ route: MEDICATION_ROUTES, url: SCHEDULE, role, fixtures: [RECIPIENT_HERE] });
    await expect.poll(says).toBe(true);
    await expect.element(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  });

  test("never once the day's doses are all given, or beside an as-needed medication", async () => {
    const given = await open([DONEPEZIL]);
    for (const time of [T1, T2]) {
      await userEvent.click(await found(() => slot(DONEPEZIL.id, time)?.querySelector("[data-give]")));
      await expect.poll(() => slotState(DONEPEZIL.id, time)).toBe("given");
    }
    expect(says()).toBe(false);
    await given.screen.unmount();

    const asNeeded = await open([ONDANSETRON]);
    await asNeeded.settle();
    expect(says()).toBe(false);
  });
});

describe("times of their own", () => {
  test("both slots due; one tap on Given logs the slot now with the medication's dose, queued; Skipped… asks for a note, then marks the slot skipped with it; a log the device refuses shows its error on the row, and no toast", async () => {
    // A dose longer than a dose may be (made elsewhere): its Given can't be written.
    const LONG = fx.medication({
      name: "Donepezil",
      dose: "1 tablet ".repeat(20),
      schedule: { type: "scheduled", slots: [{ time: T1 }] },
    });
    const device = await open([DONEPEZIL, LONG]);
    await userEvent.click(await found(() => slot(LONG.id, T1)?.querySelector("[data-give]")));
    await expect
      .poll(() => slot(LONG.id, T1)?.querySelector('[role="alert"]')?.textContent ?? "")
      .not.toBe("");
    expect(slotState(LONG.id, T1)).toBe("due");
    expect(await doses(device)).toHaveLength(0);
    expect(TOAST()).toBeNull();
    expect(slotState(DONEPEZIL.id, T1)).toBe("due");
    expect(slotState(DONEPEZIL.id, T2)).toBe("due");
    // Its state pill sits at the card's bottom right, under its Give (B-2501).
    const give = await found(() => slot(DONEPEZIL.id, T1)?.querySelector<HTMLElement>("[data-give]"));
    const pill = slot(DONEPEZIL.id, T1)?.querySelector<HTMLElement>("[data-slot-state]");
    expect(pill?.getBoundingClientRect().top).toBeGreaterThanOrEqual(give.getBoundingClientRect().bottom);
    // Each time block's heading reads by the locale; its data attribute keeps the stored "HH:MM".
    for (const time of [T1, T2]) {
      const block = TODAY()?.querySelector<HTMLElement>(`[data-slot-time="${time}"]`);
      expect(block?.querySelector("h3")?.textContent).toBe(clockText(time, activeWords()));
    }
    // Her times need no note where the device is too; in New York they say whose they are.
    const note = scheduleZoneNote(TEST_TIME_ZONE, deviceZone());
    // Here, not the note a device elsewhere would show.
    const elsewhere = scheduleZoneNote(TEST_TIME_ZONE, "UTC") ?? "";
    expect(elsewhere).toBeTruthy();
    if (note) await expect.poll(() => TODAY()?.textContent).toContain(note);
    else await expect.poll(() => TODAY()?.textContent).not.toContain(elsewhere);
    await userEvent.click(await found(() => slot(DONEPEZIL.id, T1)?.querySelector("[data-give]")));
    await expect.poll(() => slotState(DONEPEZIL.id, T1)).toBe("given");
    expect(slotState(DONEPEZIL.id, T2)).toBe("due");
    expect(await doses(device)).toMatchObject([
      { medicationId: DONEPEZIL.id, status: "given", amount: "1 tablet", scheduledFor: T1 },
    ]);
    const queued = (await device.queued()).filter((w) => w.type === "timeline_entry");
    expect(queued).toHaveLength(1);

    // Its toast; Undo removes exactly that dose, and the slot is due again.
    await expect.element(undoToast("Donepezil logged")).toBeVisible();
    await undo("Donepezil logged");
    await expect.poll(() => slotState(DONEPEZIL.id, T1)).toBe("due");
    expect(await doses(device)).toHaveLength(0);
    await expect.poll(TOAST).toBeNull();

    await mark(slot(DONEPEZIL.id, T2)!, "Skipped…", "Asleep");
    await expect.poll(() => slotState(DONEPEZIL.id, T2)).toBe("skipped");
    await expect.poll(() => OPEN_DIALOG()).toBeNull();
    expect(await doses(device)).toMatchObject([
      { medicationId: DONEPEZIL.id, status: "skipped", scheduledFor: T2, note: "Asleep", amount: null },
    ]);
    await expect.element(undoToast("Donepezil marked skipped")).toBeVisible();
  });

  test("with the recipient in another zone, her slots are read in her zone, and Today says whose times they are", async () => {
    // Noon in Chicago, a zone apart from either test zone: a slot at 11:57 her time is due now.
    fixClock(new Date("2027-06-09T17:00:00Z"));
    const CHICAGO = fx.medication({
      name: "Donepezil",
      strength: "5 mg",
      schedule: { type: "scheduled", slots: [{ time: "11:57" }, { time: T1 }] },
    });
    await open([fx.recipient({ timeZone: "America/Chicago" }), CHICAGO]);
    expect(slotState(CHICAGO.id, "11:57")).toBe("due");
    // 09:54 her time was two hours ago: overdue.
    expect(slotState(CHICAGO.id, T1)).toBe("overdue");
    const chicago = scheduleZoneNote("America/Chicago", deviceZone()) ?? "";
    expect(chicago).toBeTruthy();
    await expect.poll(() => TODAY()?.textContent).toContain(chicago);
  });
});

describe("as needed", () => {
  afterEach(() => vi.restoreAllMocks());

  test("Log counts it; past the maximum the next Log asks first ('1 of 1 already given in the last 24 hours') and saves on Log anyway", async () => {
    const device = await open([ONDANSETRON]);
    const row = () => TODAY()!.querySelector<HTMLElement>(`[data-as-needed="${ONDANSETRON.id}"]`)!;
    expect(row().textContent).toContain("0 of 1 in the last 24 hours");
    await userEvent.click(await found(() => row().querySelector("[data-log-as-needed]")));
    await expect.poll(() => row().textContent).toContain("1 of 1 in the last 24 hours");
    await expect.element(undoToast("Ondansetron logged")).toBeVisible();
    await userEvent.click(await found(() => row().querySelector("[data-log-as-needed]")));
    await expect
      .poll(() => OPEN_DIALOG()?.textContent ?? "")
      .toContain("1 of 1 already given in the last 24 hours");
    expect(await doses(device)).toHaveLength(1);
    await userEvent.click(await found(() => dialogButton("Log anyway")));
    await expect.poll(() => row().textContent).toContain("2 of 1 in the last 24 hours");
    expect(await doses(device)).toMatchObject([
      { medicationId: ONDANSETRON.id, status: "given", amount: "1 tablet" },
      { medicationId: ONDANSETRON.id, status: "given", amount: "1 tablet" },
    ]);
  });

  test("a double click on Log, presses before the row counts it and one just after give one dose, the next row's Log its own; Log past the hold, or after Undo, logs again", async () => {
    const IBUPROFEN = fx.medication({ name: "Ibuprofen", dose: "2 tablets", schedule: { type: "asNeeded" } });
    // The hold's timer waits for `release`, so a slow machine can't outlast it.
    const held: (() => void)[] = [];
    const setTimer = window.setTimeout.bind(window);
    vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, ms?: number, ...args: unknown[]) =>
      ms === HOLD_MS ? held.push(run) + 99_999_000 : setTimer(run, ms, ...args)) as typeof setTimeout);
    const release = () => held.splice(0).forEach((run) => run());
    const device = await open([ONDANSETRON, IBUPROFEN]);
    const logOf = (medicationId: string) =>
      found(() =>
        TODAY()?.querySelector<HTMLElement>(`[data-as-needed="${medicationId}"] [data-log-as-needed]`),
      );
    const logged = async () => (await doses(device)).map((d) => d.medicationId).sort();
    const [first, second] = [await logOf(IBUPROFEN.id), await logOf(ONDANSETRON.id)];
    // Presses on every task from the double click until the row shows the dose: some land once it's written.
    const count = () =>
      first.closest("[data-as-needed]")?.querySelector("[data-as-needed-count]")?.textContent;
    const before = count();
    const tasks = new MessageChannel();
    tasks.port1.onmessage = () => {
      if (count() !== before) return tasks.port1.close();
      first.click();
      tasks.port2.postMessage(null);
    };
    first.addEventListener("click", () => tasks.port2.postMessage(null), { once: true });
    await userEvent.dblClick(first);
    await expect.poll(count).not.toBe(before);
    // A slow double click's second press: the write is through, the row counts it, Log takes presses again.
    await expect.poll(() => first.matches(":disabled")).toBe(false);
    await userEvent.click(first);
    await userEvent.click(second);
    await expect.element(undoToast("Ondansetron logged")).toBeVisible();
    await device.settle();
    expect(await logged()).toEqual([IBUPROFEN.id, ONDANSETRON.id].sort());

    await undo("Ondansetron logged");
    await expect.poll(logged).toEqual([IBUPROFEN.id]);
    // The row has to show it undone: while it still counts the dose, Log asks first.
    await expect
      .poll(() => TODAY()?.querySelector(`[data-as-needed="${ONDANSETRON.id}"]`)?.textContent)
      .toContain("0 of 1 in the last 24 hours");
    release();
    await userEvent.click(await logOf(ONDANSETRON.id));
    await userEvent.click(first);
    await expect.poll(logged).toEqual([IBUPROFEN.id, IBUPROFEN.id, ONDANSETRON.id].sort());
  });
});

describe("an as-needed Med time", () => {
  const KIT_TIMING = { type: "asNeeded", maxPerDay: 4, minMinutes: 240 } as const;
  /** "Comfort kit": as needed, up to 4 in 24 hours, 4 hours apart; two medications in it, one with its own amount. */
  const KIT = medicationPass({
    name: "Comfort kit",
    time: "08:00",
    timing: pgJson(KIT_TIMING),
    sortOrder: 2,
  });
  const inKit = (name: string, amount?: string) =>
    fx.medication({
      name,
      strength: "200 mg",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ passId: KIT.id, ...(amount && { amount }) }] },
    });
  const KIT_A = inKit("Kitaprofen", "2 tablets");
  const KIT_B = inKit("Kitamol");
  const kitWorld = [KIT, KIT_A, KIT_B, ONDANSETRON];

  const group = () => TODAY()?.querySelector<HTMLElement>(`[data-as-needed-pass="${KIT.id}"]`) ?? null;
  const rowIn = (root: HTMLElement | null | undefined, medicationId: string) =>
    root?.querySelector<HTMLElement>(`[data-as-needed="${medicationId}"]`) ?? null;
  const givenEarlier = (medicationId: string, minutes: number) =>
    fx.dose({
      medicationId,
      occurredAt: clockMoment(minutes),
      details: JSON.stringify({ medicationId, status: "given", amount: "1 tablet", passId: KIT.id }),
    });

  test("shows once, with its limits, today's count and both medications; the others as needed show as before; Given all writes one dose of each in one round, with each one's amount; Undo removes both; a medication's own Log in it writes its amount there, not its usual dose (B-1456)", async () => {
    const device = await open(kitWorld);
    await expect.poll(group).toBeTruthy();
    expect(TODAY()?.querySelectorAll("[data-as-needed-pass]")).toHaveLength(1);
    expect(group()?.querySelector("[data-pass-name]")?.textContent).toBe("Comfort kit");
    expect(group()?.querySelector("[data-pass-timing]")?.textContent).toBe(passTimingText(KIT_TIMING));
    expect(group()?.querySelector("[data-as-needed-count]")?.textContent).toBe("0 of 4 in the last 24 hours");
    expect(rowIn(group(), KIT_A.id)).toBeTruthy();
    expect(rowIn(group(), KIT_B.id)).toBeTruthy();
    // Each once: in its group, not again on its own.
    expect(TODAY()?.querySelectorAll(`[data-as-needed="${KIT_A.id}"]`)).toHaveLength(1);
    expect(TODAY()?.querySelectorAll(`[data-as-needed="${KIT_B.id}"]`)).toHaveLength(1);
    const own = rowIn(TODAY(), ONDANSETRON.id);
    expect(own).toBeTruthy();
    expect(group()?.contains(own)).toBe(false);
    expect(own?.textContent).toContain("0 of 1 in the last 24 hours");

    await userEvent.click(await found(() => group()?.querySelector("[data-given-all]")));
    await expect.element(undoToast("Comfort kit logged")).toBeVisible();
    expect(OPEN_DIALOG()).toBeNull();
    const logged = await doses(device);
    expect(logged.map((d) => d.medicationId).sort()).toEqual([KIT_A.id, KIT_B.id].sort());
    expect(logged.every((d) => d.status === "given" && d.passId === KIT.id && !d.scheduledFor)).toBe(true);
    expect(logged[0]?.passLogId).toBeTruthy();
    expect(new Set(logged.map((d) => d.passLogId)).size).toBe(1);
    expect(logged.find((d) => d.medicationId === KIT_A.id)?.amount).toBe("2 tablets");
    expect(logged.find((d) => d.medicationId === KIT_B.id)?.amount).toBe("1 tablet");
    await expect
      .poll(() => group()?.querySelector("[data-as-needed-count]")?.textContent)
      .toBe("1 of 4 in the last 24 hours");
    await expect.poll(() => group()?.querySelector("[data-as-needed-next]")?.textContent ?? "").not.toBe("");

    await undo("Comfort kit logged");
    await expect.poll(async () => (await doses(device)).length).toBe(0);
    await expect.poll(TOAST).toBeNull();
    await expect
      .poll(() => group()?.querySelector("[data-as-needed-count]")?.textContent)
      .toBe("0 of 4 in the last 24 hours");

    await userEvent.click(await found(() => rowIn(group(), KIT_A.id)?.querySelector("[data-log-as-needed]")));
    await expect.element(undoToast("Kitaprofen logged")).toBeVisible();
    expect(await doses(device)).toMatchObject([
      { medicationId: KIT_A.id, status: "given", amount: "2 tablets" },
    ]);
  });

  test("inside its gap Given all asks 'Log anyway?' first; Cancel writes nothing, Log anyway writes the round", async () => {
    const device = await open([...kitWorld, givenEarlier(KIT_A.id, -60)]);
    await expect
      .poll(() => group()?.querySelector("[data-as-needed-next]")?.textContent ?? "")
      .toContain("Next dose from");
    await userEvent.click(await found(() => group()?.querySelector("[data-given-all]")));
    await expect.poll(() => OPEN_DIALOG()?.textContent ?? "").toContain("Log Comfort kit anyway?");
    expect(plain(OPEN_DIALOG())).toContain("Kitaprofen 200 mg");
    expect(OPEN_DIALOG()?.textContent).toContain("At least 4 hours between doses");
    await userEvent.click(await found(() => dialogButton("Cancel")));
    await expect.poll(OPEN_DIALOG).toBeNull();
    expect(await doses(device)).toHaveLength(1);
    expect(TOAST()).toBeNull();

    await userEvent.click(await found(() => group()?.querySelector("[data-given-all]")));
    await userEvent.click(await found(() => dialogButton("Log anyway")));
    await expect.element(undoToast("Comfort kit logged")).toBeVisible();
    expect(await doses(device)).toHaveLength(3);
  });

  test("a viewer sees Today and each slot's state, the group and its rows, and each pass's state, with no logging controls, Given all, Given, Log or ⋯", async () => {
    await open([DONEPEZIL, ...kitWorld, ROUNDS, ROUND_2, XA, YB, ZC, WD], "viewer");
    expect(slotState(DONEPEZIL.id, T1)).toBe("due");
    await expect.poll(group).toBeTruthy();
    expect(rowIn(group(), KIT_A.id)).toBeTruthy();
    await expect.poll(() => TODAY()?.querySelector("[data-as-needed]")).toBeTruthy();
    expect(cardState(ROUND_2.id)).toBe("due");
    for (const id of [ROUNDS.id, ROUND_2.id])
      expect(
        card(id)?.querySelectorAll("[data-given-all], [data-give], [aria-label^='More for']"),
      ).toHaveLength(0);
    expect(document.querySelector<HTMLElement>("[data-pass-undo]")).toBeNull();
    expect(TODAY()?.querySelectorAll("[data-given-all], [data-log-as-needed]")).toHaveLength(0);
    // A pass's expand isn't a logging control.
    await expect.poll(() => TODAY()?.querySelectorAll("button:not([data-pass-expand])")).toHaveLength(0);
  });

  test.each(["en", "es"] as const)(
    "Given all twice in one minute says the round was already given, in the reader's language (%s, B-1459)",
    async (language) => {
      // No gap and room in the day: the second tap asks nothing first.
      const SPRAY = medicationPass({
        name: "Throat spray",
        time: "08:00",
        timing: pgJson({ type: "asNeeded", maxPerDay: 4 }),
        sortOrder: 3,
      });
      const SPRAY_A = fx.medication({
        name: "Sprayzol",
        strength: "1 mg",
        dose: "1 spray",
        schedule: { type: "scheduled", slots: [{ passId: SPRAY.id }] },
      });
      await applyLanguage(language);
      const said = messageText(asNeededGivenThen("Throat spray"), language);
      if (language === "es") expect(said).not.toBe(asNeededGivenThen("Throat spray"));
      const device = await open([SPRAY, SPRAY_A]);
      const spray = () => TODAY()?.querySelector<HTMLElement>(`[data-as-needed-pass="${SPRAY.id}"]`) ?? null;
      await userEvent.click(await found(() => spray()?.querySelector("[data-given-all]")));
      await expect.poll(async () => (await doses(device)).length).toBe(1);
      await userEvent.click(await found(() => spray()?.querySelector("[data-given-all]")));
      await expect.poll(() => spray()?.querySelector('[role="alert"]')?.textContent).toBe(said);
      expect(await doses(device)).toHaveLength(1);
    },
  );
});

test("two medications of one name at other strengths say which is which on their cards and their Give buttons", async () => {
  const twins = ["2 mg", "5 mg"].map((strength) =>
    fx.medication({
      name: "Example Thin",
      ingredients: { lines: [{ name: "warfarin", strength }] },
      schedule: { type: "scheduled", slots: [{ time: R1 }] },
    }),
  );
  await open(twins);
  for (const [i, strength] of ["2 mg", "5 mg"].entries()) {
    const row = await found(() => slot(twins[i]!.id, R1));
    const said = (text: string | null | undefined) => text?.replace(/\u00a0/g, " ");
    expect(said(row.querySelector("[data-medication-ingredients]")?.textContent)).toContain(strength);
    expect(said(row.querySelector("[data-give]")?.getAttribute("aria-label"))).toContain(strength);
  }
});

test("one dose button stands out: the first round's or dose's still open, then the next one's once it is given", async () => {
  const COMFORT = medicationPass({
    name: "Comfort kit",
    time: "08:00",
    timing: pgJson({ type: "asNeeded", maxPerDay: 4 }),
    sortOrder: 2,
  });
  await open([ROUNDS, ROUND_2, COMFORT, XA, WD, DONEPEZIL, inPass("Kitamol", COMFORT.id)]);
  const next = () =>
    [...document.querySelectorAll("main [data-next-dose]")].map(
      (button) =>
        button.closest<HTMLElement>("[data-slot]")?.dataset.slot ??
        button.closest<HTMLElement>("[data-pass]")?.dataset.pass,
    );
  await expect.poll(next).toEqual([`pass:${ROUNDS.id}`]);
  // An as-needed Med time is never due next: its Given all looks as a later round's does.
  const fill = (root: Element | null | undefined) =>
    getComputedStyle(root!.querySelector("[data-given-all]")!).backgroundColor;
  const kit = await found(() => TODAY()?.querySelector(`[data-as-needed-pass="${COMFORT.id}"]`));
  expect(fill(kit)).toBe(fill(card(ROUND_2.id)));
  expect(fill(kit)).not.toBe(fill(card(ROUNDS.id)));
  // A medication's own Given in the round isn't a second one.
  await expand(ROUNDS.id);
  expect(slot(XA.id, R1, card(ROUNDS.id))?.querySelector("[data-give]")).toBeTruthy();
  expect(next()).toEqual([`pass:${ROUNDS.id}`]);
  await userEvent.click(await found(() => card(ROUNDS.id)?.querySelector("[data-given-all]")));
  await expect.poll(next).toEqual([`${DONEPEZIL.id}@${T1}`]);
});

describe("passes", () => {
  const passWorld = [ROUNDS, ROUND_2, XA, YB, ZC, WD];

  test("a pass's expander shows and hides its medications, and says which it is; Today groups by pass: its name, Due and Given all for writers; a slot in it shows the pass's amount; a pass and a medication at a time of its own at the same time share one time header (B-2494); Given all logs every open medication in one round with each slot's amount, offers Undo; Undo removes exactly those doses; Refused… in a pass, and a dose from another device with who logged it; Given all then logs only what's open, in the same round", async () => {
    const OWN = fx.medication({
      name: "Vb",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ time: R1 }] },
    });
    const device = await open([...passWorld, OWN]);
    const button = await found(() => card(ROUNDS.id)?.querySelector<HTMLElement>("[data-pass-expand]"));
    const row = () => slot(XA.id, R1, card(ROUNDS.id));
    const shown = () => row()?.checkVisibility({ visibilityProperty: true });
    const region = document.getElementById(button.getAttribute("aria-controls") ?? "");
    expect(region?.contains(row() ?? null)).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(shown()).toBe(false);

    await userEvent.click(button);
    await expect.poll(() => button.getAttribute("aria-expanded")).toBe("true");
    await expect.poll(shown).toBe(true);

    await userEvent.click(button);
    await expect.poll(() => button.getAttribute("aria-expanded")).toBe("false");
    await expect.poll(shown).toBe(false);

    expect(cardState(ROUNDS.id)).toBe("due");
    const shownTime = clockText(R1, activeWords());
    expect(shownTime).not.toBe(R1);
    expect(card(ROUNDS.id)?.getAttribute("aria-label")).toContain(shownTime);
    // One time display (B-2494): the time header above the card says the time, the card's title doesn't.
    const block = card(ROUNDS.id)?.closest<HTMLElement>("[data-slot-time]");
    expect(block?.dataset.slotTime).toBe(R1);
    expect(block?.querySelector("h3")?.textContent).toBe(shownTime);
    expect(card(ROUNDS.id)?.querySelector("h4")?.textContent).toBe("Rounds");
    expect(card(ROUNDS.id)?.querySelector("[data-pass-name]")?.textContent).toBe("Rounds");
    expect(card(ROUNDS.id)?.querySelector("[data-pass-badge]")?.textContent).toBe(
      passStateText({ state: "due", partly: false, open: [] }),
    );
    const givenAll = await found(() => card(ROUNDS.id)?.querySelector<HTMLElement>("[data-given-all]"));
    // The round's pill sits at the card's bottom right, under Given all (B-2501).
    const pill = card(ROUNDS.id)?.querySelector<HTMLElement>("[data-pass-badge]");
    expect(pill?.parentElement?.contains(givenAll)).toBe(true);
    expect(pill?.getBoundingClientRect().top).toBeGreaterThanOrEqual(givenAll.getBoundingClientRect().bottom);
    await expand(ROUNDS.id);
    expect(slot(XA.id, R1, card(ROUNDS.id))?.textContent).toContain("2 tablets");
    expect(slot(YB.id, R1, card(ROUNDS.id))?.textContent).not.toContain("2 tablets");

    const blocks = [...(TODAY()?.querySelectorAll<HTMLElement>(`[data-slot-time="${R1}"]`) ?? [])];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.querySelectorAll("h3")).toHaveLength(1);
    expect(blocks[0]?.contains(card(ROUNDS.id))).toBe(true);
    expect(blocks[0]?.contains(slot(OWN.id, R1))).toBe(true);
    // Every pass sits under its time's header too.
    expect(card(ROUND_2.id)?.closest<HTMLElement>("[data-slot-time]")?.dataset.slotTime).toBe(clockAt(-4));

    await userEvent.click(await found(() => card(ROUNDS.id)?.querySelector("[data-given-all]")));
    await expect.poll(() => cardState(ROUNDS.id)).toBe("done");
    await expect.element(undoToast("Rounds logged")).toBeVisible();
    // The toast replaces the inline line.
    expect(document.querySelector("[data-pass-undo]")).toBeNull();
    const logged = await doses(device);
    expect(logged.map((d) => d.medicationId).sort()).toEqual([XA.id, YB.id, ZC.id].sort());
    expect(new Set(logged.map((d) => d.passLogId)).size).toBe(1);
    expect(logged[0]?.passLogId).toBeTruthy();
    expect(logged.find((d) => d.medicationId === XA.id)?.amount).toBe("2 tablets");
    expect(logged.every((d) => d.passId === ROUNDS.id && d.status === "given")).toBe(true);
    // The other pass is untouched.
    expect(cardState(ROUND_2.id)).toBe("due");

    await undo("Rounds logged");
    await expect.poll(() => cardState(ROUNDS.id)).toBe("due");
    await expect.poll(TOAST).toBeNull();
    expect(card(ROUNDS.id)?.hasAttribute("data-pass-partly")).toBe(false);
    expect(await doses(device)).toHaveLength(0);
    // Soft deletes: the three rows stay, deleted.
    const all = await device.query<{ n: number }>(
      "SELECT count(*) AS n FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NOT NULL",
    );
    expect(all[0]?.n).toBe(3);

    const writtenBefore = (await device.queued()).filter((w) => w.type === "timeline_entry").length;
    await expand(ROUNDS.id);
    await mark(slot(YB.id, R1)!, "Refused…", "Spat it out");
    await expect.poll(() => slotState(YB.id, R1)).toBe("refused");
    const [refused] = await doses(device);
    expect(refused).toMatchObject({ status: "refused", note: "Spat it out", passId: ROUNDS.id });
    expect(refused?.passLogId).toBeTruthy();
    await expect.element(undoToast("Yb marked refused")).toBeVisible();

    // Sam gives Xa on his phone, in the same round.
    await device.sync(
      fx.dose({
        medicationId: XA.id,
        createdBy: SAM.id,
        occurredAt: clockMoment(-1),
        details: JSON.stringify({
          medicationId: XA.id,
          status: "given",
          amount: "2 tablets",
          scheduledFor: R1,
          passId: ROUNDS.id,
          passLogId: refused!.passLogId,
        }),
      }),
    );
    await device.settle();
    expect(slotState(XA.id, R1)).toBe("given");
    expect(slot(XA.id, R1)?.querySelector("[data-logged-by]")?.textContent).toContain("Sam Okafor");
    const summary = card(ROUNDS.id)!.querySelector("[data-pass-summary]")!.textContent;
    expect(summary).toContain("Sam Okafor");
    expect(summary).toContain("2 of 3");
    expect(card(ROUNDS.id)?.querySelector("[data-pass-badge]")?.textContent).toBe(
      passStateText({ state: "due", partly: true, open: [ZC] }),
    );

    await userEvent.click(await found(() => card(ROUNDS.id)?.querySelector("[data-given-all]")));
    await expect.poll(() => cardState(ROUNDS.id)).toBe("done");
    const after = await doses(device);
    expect(after.map((d) => [d.medicationId, d.status])).toEqual(
      expect.arrayContaining([
        [XA.id, "given"],
        [YB.id, "refused"],
        [ZC.id, "given"],
      ]),
    );
    expect(after).toHaveLength(3);
    expect(new Set(after.map((d) => d.passLogId)).size).toBe(1);
    // Only Zc's is this device's new write (Sam's came by sync).
    const queued = (await device.queued()).filter((w) => w.type === "timeline_entry");
    expect(queued).toHaveLength(writtenBefore + 2);
  });

  test("Given all, Undo, then Given on one slot shows that slot given once; two single Given taps in one pass share one round; a pass slot's Given logs the dose with its pass and amount; once the pass moves, that dose still answers its slot", async () => {
    const device = await open([ROUNDS, XA, YB]);
    await userEvent.click(await found(() => card(ROUNDS.id)?.querySelector("[data-given-all]")));
    await expect.poll(() => cardState(ROUNDS.id)).toBe("done");
    await undo("Rounds logged");
    await expect.poll(() => cardState(ROUNDS.id)).toBe("due");
    await expand(ROUNDS.id);
    await userEvent.click(await found(() => slot(XA.id, R1)?.querySelector("[data-give]")));
    await expect.poll(() => slotState(XA.id, R1)).toBe("given");
    expect(slotState(YB.id, R1)).toBe("due");
    expect((await doses(device)).map((d) => d.medicationId)).toEqual([XA.id]);
    await userEvent.click(await found(() => slot(YB.id, R1)?.querySelector("[data-give]")));
    await expect.poll(() => slotState(YB.id, R1)).toBe("given");
    const logged = await doses(device);
    expect(logged).toHaveLength(2);
    expect(logged[0]?.passLogId).toBeTruthy();
    expect(new Set(logged.map((d) => d.passLogId)).size).toBe(1);
    expect(logged.find((d) => d.medicationId === XA.id)).toMatchObject({
      passId: ROUNDS.id,
      amount: "2 tablets",
      scheduledFor: R1,
    });
    // The pass retimed (another device, or the Passes screen): the slot moves with it, still given.
    const later = clockAt(-2);
    await device.sync(medicationPass({ id: ROUNDS.id, name: "Rounds", time: later, sortOrder: 0 }));
    await device.settle();
    expect(slot(XA.id, R1)).toBeNull();
    expect(slotState(XA.id, later)).toBe("given");
    expect(cardState(ROUNDS.id)).toBe("done");
  });

  test("Given all and Given log once on a double click and a press before the dose shows; Given after Undo logs again", async () => {
    const device = await open([ROUNDS, XA, YB, DONEPEZIL]);
    const logged = async () => (await doses(device)).map((d) => d.medicationId).sort();
    // A double click, led by two presses at once (the second before any render, the first's write still out),
    // then one as soon as the button takes presses again: the dose is written, not shown yet.
    const pressAgain = async (button: HTMLElement) => {
      let pressed = false;
      const observer = new MutationObserver(() => {
        if (pressed || button.matches(":disabled")) return;
        pressed = true;
        button.click();
      });
      observer.observe(button, { attributeFilter: ["disabled"] });
      const twice = () => [1, 2].forEach(() => button.click());
      button.addEventListener("pointerdown", twice, { once: true });
      await userEvent.dblClick(button);
      await expect.poll(() => button.isConnected).toBe(false);
      observer.disconnect();
      await device.settle();
    };
    const give = () => found(() => slot(DONEPEZIL.id, T1)?.querySelector<HTMLElement>("[data-give]"));

    await pressAgain(await found(() => card(ROUNDS.id)?.querySelector<HTMLElement>("[data-given-all]")));
    expect(await logged()).toEqual([XA.id, YB.id].sort());
    await pressAgain(await give());
    expect(await logged()).toEqual([XA.id, YB.id, DONEPEZIL.id].sort());
    expect(TODAY()?.querySelector('[role="alert"]')).toBeNull();

    await undo("Donepezil logged");
    await expect.poll(logged).toEqual([XA.id, YB.id].sort());
    await userEvent.click(await give());
    await expect.poll(logged).toEqual([XA.id, YB.id, DONEPEZIL.id].sort());
  });

  test("two Given doses on yesterday's slot leave today's due, not given", async () => {
    const DAY = 24 * 60;
    const added = clockMoment(-3 * DAY);
    const med = fx.medication({
      name: "Xa",
      strength: "5 mg",
      dose: "1 tablet",
      startedOn: added.slice(0, 10),
      createdAt: added,
      updatedAt: added,
      schedule: { type: "scheduled", slots: [{ passId: ROUNDS.id }] },
    });
    const yesterdays = [-DAY - 5, -DAY + 10].map((minutes) =>
      fx.dose({
        medicationId: med.id,
        occurredAt: clockMoment(minutes),
        details: JSON.stringify({
          medicationId: med.id,
          status: "given",
          amount: "1 tablet",
          scheduledFor: R1,
          passId: ROUNDS.id,
        }),
      }),
    );
    await open([ROUNDS, med, ...yesterdays]);
    await expect.poll(() => cardState(ROUNDS.id)).toBe("due");
    await expand(ROUNDS.id);
    expect(slotState(med.id, R1)).toBe("due");
  });

  test("a medication added after its pass's time has no overdue dose, and Given all leaves it out", async () => {
    const added = clockMoment(-3);
    const late = fx.medication({
      name: "Late",
      strength: "5 mg",
      dose: "1 tablet",
      createdAt: added,
      updatedAt: added,
      schedule: { type: "scheduled", slots: [{ passId: ROUNDS.id }] },
    });
    const start = fx.medicationChange({ medicationId: late.id, occurredAt: added });
    const device = await open([ROUNDS, XA, late, start]);
    await expect.poll(() => cardState(ROUNDS.id)).toBe("due");
    await expand(ROUNDS.id);
    expect(slot(XA.id, R1, card(ROUNDS.id))).toBeTruthy();
    expect(slot(late.id, R1, card(ROUNDS.id))).toBeNull();
    expect(card(ROUNDS.id)?.querySelectorAll("[data-slot]")).toHaveLength(1);

    await userEvent.click(await found(() => card(ROUNDS.id)?.querySelector("[data-given-all]")));
    await expect.poll(async () => (await doses(device)).map((d) => d.medicationId)).toEqual([XA.id]);
  });

  test("medications added after the day's Med times show when each starts, to a viewer too, and no dose due or missed", async () => {
    const evening = zonedInstant("2027-06-09", "20:30", TEST_TIME_ZONE);
    fixClock(evening);
    const added = at(evening);
    const both = fx.medication({
      name: "Late",
      createdAt: added,
      updatedAt: added,
      schedule: { type: "scheduled", slots: [{ passId: MORNING.id }, { passId: EVENING.id }] },
    });
    const start = fx.medicationChange({ medicationId: both.id, occurredAt: added });
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: SCHEDULE,
      role: "viewer",
      fixtures: [RECIPIENT_HERE, MORNING, EVENING, both, start],
    });
    const line = (name: string, time: string) =>
      textOf(medications)("schedule.startsTomorrow", { name, time: clockText(time, activeWords()) });
    await expect
      .poll(() => [...(TODAY()?.querySelectorAll("[data-starts-tomorrow]") ?? [])].map((p) => p.textContent))
      .toEqual([line("Morning", "08:00"), line("Evening", "20:00")]);
    expect(TODAY()?.querySelectorAll("[data-slot], [data-pass], [data-missed]")).toHaveLength(0);
  });
});

describe("every few hours", () => {
  /** Due at 09:55 (5 minutes back), then every 4 hours. */
  const MORPHINE = fx.medication({
    name: "Morphine oral solution",
    strength: "10 mg/5 mL",
    dose: "2.5 mL",
    // From the due time since 05:55 yesterday: 05:55 today is missed, 09:55 due, 13:55 next.
    schedule: { type: "interval", everyMinutes: 240, from: "due", startsAt: clockMoment(-5 - 28 * 60) },
  });
  /** From when given, first due at 09:55. */
  const LORAZEPAM = fx.medication({
    name: "Lorazepam",
    strength: "0.5 mg",
    dose: "1 tablet",
    schedule: { type: "interval", everyMinutes: 240, from: "given", startsAt: clockMoment(-5) },
  });
  const slotTimes = (medicationId: string) =>
    [...(TODAY()?.querySelectorAll<HTMLElement>(`[data-slot^="${medicationId}@"]`) ?? [])].map((row) => ({
      time: row.dataset.slot?.split("@")[1],
      state: row.querySelector<HTMLElement>("[data-slot-state]")?.dataset.slotState,
    }));

  test("shows the dose due now and only its next one, not the day laid out ahead; one added an hour ago that starts in two days has no dose today, its started entry dated at the add; Given logs the due one; the next comes due an interval after it was given", async () => {
    const added = clockMoment(-60);
    const later = fx.medication({
      name: "Later",
      strength: "5 mg",
      dose: "1 tablet",
      startedOn: clockMoment(2 * 24 * 60).slice(0, 10),
      createdAt: added,
      updatedAt: added,
      schedule: { type: "interval", everyMinutes: 240, from: "due", startsAt: added },
    });
    const start = fx.medicationChange({ medicationId: later.id, occurredAt: added });
    const device = await open([MORPHINE, later, start, LORAZEPAM]);
    await expect
      .poll(() => slotTimes(MORPHINE.id))
      .toEqual([
        { time: clockAt(-5), state: "due" },
        { time: clockAt(4 * 60 - 5), state: "upcoming" },
      ]);
    expect(slotTimes(later.id)).toEqual([]);

    // Given logs the due one; the next comes due an interval after it was given.
    await expect.poll(() => slotTimes(LORAZEPAM.id)).toEqual([{ time: clockAt(-5), state: "due" }]);
    await userEvent.click(await found(() => slot(LORAZEPAM.id, clockAt(-5))?.querySelector("[data-give]")));
    await expect.poll(() => slotState(LORAZEPAM.id, clockAt(-5))).toBe("given");
    const [given] = await doses(device);
    expect(given).toMatchObject({ medicationId: LORAZEPAM.id, status: "given", amount: "1 tablet" });
    // Four hours after the moment it was given (the clock runs on a little from 10:00).
    const next = new Date(new Date(given!.occurredAt).getTime() + 4 * 3_600_000);
    const nextTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: TEST_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
    }).format(next);
    await expect
      .poll(() => slotTimes(LORAZEPAM.id))
      .toEqual([
        { time: clockAt(-5), state: "given" },
        { time: nextTime, state: "upcoming" },
      ]);
  });
});
