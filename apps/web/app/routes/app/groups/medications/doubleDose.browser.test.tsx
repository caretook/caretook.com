import type { Fixture } from "../../../../../test/fixtures";
import type { DoseRow } from "./medicationWorld";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { textContrast } from "@caretook/ui/test";
import { fixClock, found } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { fx, medicationPass, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import {
  CLOCK,
  clockAt,
  clockMoment,
  dialogButton,
  DOSES_SQL,
  MEDICATION_ROUTES,
  medicationUrl,
  OPEN_DIALOG,
  plain,
  SCHEDULE,
} from "./medicationWorld";
import { clockText } from "@caretook/data/domain";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { activeWords } from "~/lib/i18n/useWords";

/** A stored time as the app writes it: the AM and PM or 24-hour clock of the language. */
const clockAs = (time: string) => clockText(time, activeWords());

// A double dose called out (B-606): a slot given twice reads "Given twice:
// 9:55 and 9:58" beside a warning badge on Today's row, on its pass's card
// (closed), and on the medication's page; an as-needed one past its maximum
// says so with each time. Viewers see it too; a single dose shows nothing.
// Which dose is extra is dueDoses.test.ts's. An as-needed gap still running
// says when the next dose is allowed, and Log asks before a dose too soon.

const RECIPIENT_HERE = fx.recipient({ timeZone: TEST_TIME_ZONE });

const ROUNDS = medicationPass({ name: "Rounds", time: clockAt(-10), sortOrder: 0 });
const DONEPEZIL = fx.medication({
  name: "Donepezil",
  strength: "5 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ time: clockAt(-6) }] },
});
const XA = fx.medication({
  name: "Xa",
  strength: "5 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ passId: ROUNDS.id }] },
});
const ONDANSETRON = fx.medication({
  name: "Ondansetron",
  strength: "4 mg",
  dose: "1 tablet",
  schedule: { type: "asNeeded", maxPerDay: 1 },
});

const IBUPROFEN = fx.medication({
  name: "Ibuprofen",
  strength: "200 mg",
  dose: "1 tablet",
  schedule: { type: "asNeeded", minMinutes: 240 },
});
const LORATADINE = fx.medication({
  name: "Loratadine",
  strength: "10 mg",
  dose: "1 tablet",
  schedule: { type: "asNeeded" },
});

/** A given dose `minutes` from 10:00, for a slot (`scheduledFor`, `passId`) or as needed. */
const given = (
  medication: { id: string },
  minutes: number,
  slot: { scheduledFor?: string; passId?: string } = {},
) =>
  fx.dose({
    medicationId: medication.id,
    occurredAt: clockMoment(minutes),
    details: JSON.stringify({ medicationId: medication.id, status: "given", amount: "1 tablet", ...slot }),
  });

const twiceText = (a: number, b: number) => `Given twice: ${clockAs(clockAt(a))} and ${clockAs(clockAt(b))}`;

const TODAY = () => document.querySelector<HTMLElement>("main [data-today]");
const warnings = (root: Element | null | undefined) =>
  [...(root?.querySelectorAll<HTMLElement>("[data-extra-dose-text]") ?? [])].map(plain);

const openToday = async (fixtures: Fixture[], role: "caretaker" | "viewer" = "caretaker") => {
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: SCHEDULE,
    role,
    fixtures: [RECIPIENT_HERE, fixtures],
  });
  await expect.poll(() => TODAY()?.querySelector("[data-slot], [data-as-needed], [data-pass]")).toBeTruthy();
  return device;
};

beforeEach(() => {
  fixClock(CLOCK);
});
afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.theme;
});

describe("Today", () => {
  test("a slot given twice shows the warning with both times on its row", async () => {
    await openToday([
      DONEPEZIL,
      given(DONEPEZIL, -5, { scheduledFor: clockAt(-6) }),
      given(DONEPEZIL, -2, { scheduledFor: clockAt(-6) }),
    ]);
    const row = await found(() => TODAY()?.querySelector(`[data-slot="${DONEPEZIL.id}@${clockAt(-6)}"]`));
    await expect.poll(() => warnings(row)).toEqual([twiceText(-5, -2)]);
    expect(row.querySelector("[data-extra-dose-badge]")).not.toBeNull();
  });

  test("a pass with a medication given twice says so on the closed card, and in its row once open", async () => {
    await openToday([
      ROUNDS,
      XA,
      given(XA, -9, { passId: ROUNDS.id, scheduledFor: clockAt(-10) }),
      given(XA, -4, { passId: ROUNDS.id, scheduledFor: clockAt(-10) }),
    ]);
    const card = await found(() => TODAY()?.querySelector<HTMLElement>(`[data-pass="pass:${ROUNDS.id}"]`));
    const header = () => card.firstElementChild;
    await expect.poll(() => warnings(header())).toEqual([`Xa 5 mg: ${twiceText(-9, -4)}`]);
    await userEvent.click(await found(() => card.querySelector<HTMLElement>("[data-pass-expand]")));
    const row = await found(() => card.querySelector(`[data-slot="${XA.id}@${clockAt(-10)}"]`));
    expect(warnings(row)).toEqual([twiceText(-9, -4)]);
  });

  test("a wrap never parts the strength from its unit", async () => {
    await openToday([
      ROUNDS,
      XA,
      given(XA, -9, { passId: ROUNDS.id, scheduledFor: clockAt(-10) }),
      given(XA, -4, { passId: ROUNDS.id, scheduledFor: clockAt(-10) }),
    ]);
    const span = await found(() => TODAY()?.querySelector<HTMLElement>("[data-extra-dose-text]"));
    const node = span.firstChild!;
    const range = (from: number, to: number) => {
      const r = document.createRange();
      r.setStart(node, from);
      r.setEnd(node, to);
      return r;
    };
    const five = node.textContent!.indexOf("5");
    // Room for "Xa 5" and not the unit after it.
    span.style.width = `${Math.ceil(range(0, five + 1).getBoundingClientRect().width) + 1}px`;
    const unit = range(five + 2, five + 4);
    expect(unit.toString()).toBe("mg");
    expect(unit.getBoundingClientRect().top).toBe(range(five, five + 1).getBoundingClientRect().top);
  });

  test("an as-needed one past its maximum says so with each time", async () => {
    await openToday([ONDANSETRON, given(ONDANSETRON, -60), given(ONDANSETRON, -20)]);
    const row = await found(() => TODAY()?.querySelector(`[data-as-needed="${ONDANSETRON.id}"]`));
    await expect
      .poll(() => warnings(row))
      .toEqual([
        `Given twice in the last 24 hours (most 1): ${clockAs(clockAt(-60))} and ${clockAs(clockAt(-20))}`,
      ]);
  });

  test("a single dose, and an as-needed one at its maximum, show no warning", async () => {
    await openToday([
      DONEPEZIL,
      ROUNDS,
      XA,
      ONDANSETRON,
      given(DONEPEZIL, -5, { scheduledFor: clockAt(-6) }),
      given(XA, -9, { passId: ROUNDS.id, scheduledFor: clockAt(-10) }),
      given(ONDANSETRON, -20),
    ]);
    await expect
      .poll(
        () =>
          TODAY()?.querySelector<HTMLElement>(
            `[data-slot="${DONEPEZIL.id}@${clockAt(-6)}"] [data-slot-state]`,
          )?.dataset.slotState,
      )
      .toBe("given");
    expect(TODAY()?.querySelector(`[data-as-needed="${ONDANSETRON.id}"]`)?.textContent).toContain(
      "1 of 1 in the last 24 hours",
    );
    expect(document.querySelector("[data-extra-dose]")).toBeNull();
  });

  test.each(["light", "dark"] as const)("a viewer sees it, the badge readable in %s", async (theme) => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: SCHEDULE,
      role: "viewer",
      theme,
      fixtures: [
        RECIPIENT_HERE,
        DONEPEZIL,
        given(DONEPEZIL, -5, { scheduledFor: clockAt(-6) }),
        given(DONEPEZIL, -2, { scheduledFor: clockAt(-6) }),
      ],
    });
    const badge = await found(() => TODAY()?.querySelector("[data-extra-dose-badge]"));
    expect(textContrast(badge)).toBeGreaterThanOrEqual(4.5);
    expect(warnings(TODAY())).toEqual([twiceText(-5, -2)]);
  });
});

describe("the medication page", () => {
  const PAGE = () => document.querySelector<HTMLElement>("main [data-medication-extra-doses]");

  test("a slot given twice today shows the warning with both times", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(DONEPEZIL.id),
      fixtures: [
        RECIPIENT_HERE,
        DONEPEZIL,
        given(DONEPEZIL, -5, { scheduledFor: clockAt(-6) }),
        given(DONEPEZIL, -2, { scheduledFor: clockAt(-6) }),
      ],
    });
    const region = await found(PAGE);
    expect(warnings(region)).toEqual([twiceText(-5, -2)]);
    expect(region.querySelector("[data-extra-dose-badge]")).not.toBeNull();
  });

  test("a single dose shows none; a second one from another device brings it", async () => {
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(DONEPEZIL.id),
      fixtures: [RECIPIENT_HERE, DONEPEZIL, given(DONEPEZIL, -5, { scheduledFor: clockAt(-6) })],
    });
    await found(() => document.querySelector("main [data-medication-history]"));
    await device.settle();
    expect(PAGE()).toBeNull();
    expect(document.querySelector("[data-extra-dose]")).toBeNull();
    await device.sync(given(DONEPEZIL, -2, { scheduledFor: clockAt(-6) }));
    await device.settle();
    await expect.poll(() => warnings(PAGE())).toEqual([twiceText(-5, -2)]);
  });
});

describe("an as-needed maximum over 24 hours", () => {
  // At most 1, given 20 hours ago: from 4 hours on, whatever the calendar day.
  const doses = [given(ONDANSETRON, -20 * 60)];
  const NEXT = new RegExp(`^Next dose from ${clockAs(clockAt(240))}( tomorrow)?$`);
  const said = (root: Element | null | undefined) => ({
    count: root?.querySelector("[data-as-needed-count]")?.textContent,
    next: root?.querySelector("[data-as-needed-next]")?.textContent,
  });
  const HELD = { count: "1 of 1 in the last 24 hours", next: expect.stringMatching(NEXT) as string };

  test("a dose from the day before still counts on Today, and Log asks first", async () => {
    await openToday([ONDANSETRON, ...doses]);
    const row = () => TODAY()?.querySelector(`[data-as-needed="${ONDANSETRON.id}"]`);
    await expect.poll(() => said(row())).toEqual(HELD);
    await userEvent.click(await found(() => row()?.querySelector<HTMLElement>("[data-log-as-needed]")));
    await expect
      .poll(() => OPEN_DIALOG()?.textContent ?? "")
      .toContain("1 of 1 already given in the last 24");
  });

  test("the medication's page says the same count and time", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(ONDANSETRON.id),
      fixtures: [RECIPIENT_HERE, ONDANSETRON, ...doses],
    });
    await expect.poll(() => said(document.querySelector("main [data-medication-extra-doses]"))).toEqual(HELD);
  });
});

describe("an as-needed gap", () => {
  // Given at 9:00 with a 4-hour gap: the next dose is from 13:00.
  const NEXT = `Next dose from ${clockAs(clockAt(180))}`;
  const row = (medication: { id: string }) =>
    TODAY()?.querySelector<HTMLElement>(`[data-as-needed="${medication.id}"]`);
  const nextLine = (root: Element | null | undefined) =>
    root?.querySelector<HTMLElement>("[data-as-needed-next]")?.textContent ?? null;
  const doses = (device: { query: <T>(sql: string) => Promise<T[]> }) =>
    device.query<DoseRow>(DOSES_SQL).then((rows) => rows.filter((d) => d.medicationId === IBUPROFEN.id));
  const PAGE = () => document.querySelector<HTMLElement>("main [data-medication-extra-doses]");

  test("given an hour ago, Today says when the next dose is from; Log asks, cancel or its help link writes nothing, Log anyway writes one", async () => {
    const device = await openToday([IBUPROFEN, given(IBUPROFEN, -60)]);
    await expect.poll(() => nextLine(row(IBUPROFEN))).toBe(NEXT);
    expect(warnings(row(IBUPROFEN))).toEqual([]);
    const log = () => row(IBUPROFEN)?.querySelector<HTMLElement>("[data-log-as-needed]");
    await userEvent.click(await found(log));
    await expect.poll(() => OPEN_DIALOG()?.textContent ?? "").toContain("At least 4 hours between doses.");
    expect(OPEN_DIALOG()?.textContent).toContain(`Given at ${clockAs(clockAt(-60))}`);
    await userEvent.click(await found(() => dialogButton("Cancel")));
    await expect.poll(() => OPEN_DIALOG()).toBeNull();
    expect(await doses(device)).toHaveLength(1);

    // The help link closes the warning and logs nothing; no tab opens in the test.
    await userEvent.click(await found(log));
    const help = await found(() =>
      OPEN_DIALOG()?.querySelector<HTMLAnchorElement>('a[data-help-page="asNeeded"]'),
    );
    expect(help.href).toBe(`${HELP_SITE}${HELP_PAGES.asNeeded}`);
    const stay = (event: MouseEvent) => event.preventDefault();
    window.addEventListener("click", stay);
    try {
      await userEvent.click(help);
    } finally {
      window.removeEventListener("click", stay);
    }
    await expect.poll(() => OPEN_DIALOG()).toBeNull();
    expect(await doses(device)).toHaveLength(1);

    await userEvent.click(await found(log));
    await userEvent.click(await found(() => dialogButton("Log anyway")));
    await expect.poll(() => doses(device).then((d) => d.length)).toBe(2);
    await device.settle();
    expect(await doses(device)).toHaveLength(2);
  });

  test("given five hours ago, no line, and Log doesn't ask", async () => {
    const device = await openToday([IBUPROFEN, given(IBUPROFEN, -300)]);
    await expect.poll(() => row(IBUPROFEN)?.textContent).toContain("1 in the last 24 hours");
    expect(nextLine(row(IBUPROFEN))).toBeNull();
    await userEvent.click(
      await found(() => row(IBUPROFEN)?.querySelector<HTMLElement>("[data-log-as-needed]")),
    );
    await expect.poll(() => doses(device).then((d) => d.length)).toBe(2);
    expect(OPEN_DIALOG()).toBeNull();
  });

  test("a viewer sees the line and no Log", async () => {
    await openToday([IBUPROFEN, given(IBUPROFEN, -60)], "viewer");
    await expect.poll(() => nextLine(row(IBUPROFEN))).toBe(NEXT);
    expect(row(IBUPROFEN)?.querySelector("[data-log-as-needed]")).toBeNull();
  });

  test("a medication without a gap shows no line and Log doesn't ask", async () => {
    const device = await openToday([LORATADINE, given(LORATADINE, -60)]);
    await expect.poll(() => row(LORATADINE)?.textContent).toContain("1 in the last 24 hours");
    expect(nextLine(row(LORATADINE))).toBeNull();
    await userEvent.click(
      await found(() => row(LORATADINE)?.querySelector<HTMLElement>("[data-log-as-needed]")),
    );
    await expect
      .poll(() =>
        device
          .query<DoseRow>(DOSES_SQL)
          .then((d) => d.filter((r) => r.medicationId === LORATADINE.id).length),
      )
      .toBe(2);
    expect(OPEN_DIALOG()).toBeNull();
  });

  test("its page says when the next dose is from, as plain text, not a warning", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(IBUPROFEN.id),
      fixtures: [RECIPIENT_HERE, IBUPROFEN, given(IBUPROFEN, -60)],
    });
    const region = await found(PAGE);
    expect(nextLine(region)).toBe(NEXT);
    expect(warnings(region)).toEqual([]);
    expect(region.querySelector("[data-extra-dose]")).toBeNull();
  });

  test("its page, given five hours ago, counts it and names no next dose", async () => {
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(IBUPROFEN.id),
      fixtures: [RECIPIENT_HERE, IBUPROFEN, given(IBUPROFEN, -300)],
    });
    await found(() => document.querySelector("main [data-medication-history]"));
    await device.settle();
    expect((await found(PAGE)).querySelector("[data-as-needed-count]")?.textContent).toMatch(/^1 /);
    expect(nextLine(PAGE())).toBeNull();
  });
});
