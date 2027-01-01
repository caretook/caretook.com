import { describe, expect, it, vi } from "vitest";
import {
  asNeededCountText,
  changeText,
  refillBeforeText,
  doseWarningText,
  extraDoseText,
  overMaxText,
  dueSlotLabel,
  missedText,
  slotStateText,
  doseSlotText,
  doseText,
  formatDate,
  listText,
  medicationSummaryLine,
  scheduleChangeParts,
  scheduleText,
  scheduleZoneNote,
  stoppedText,
  givenAllLabel,
  givePassText,
  medicationCountText,
  passLoggedLabel,
  passLoggedText,
  passMovedText,
  passStateText,
  passTitle,
  clockAt,
} from "./medicationDisplay";
import {
  ingredientsPerText,
  ingredientsText,
  ingredientSummary,
  chosenMedicationName,
  shortMedicationName,
  shownIngredients,
  toldApart,
} from "./medicationDisplay";
import { medicationTitle } from "./medicationIngredients";
import { REMOVED_PASS } from "./medicationPass";
import {
  medicationChange,
  medicationScheduleZSchema,
  sameSchedule,
  type MedicationContent,
  type MedicationSchedule,
} from "./medication";
import { translatedMessage } from "../../../i18n/messageText";
import { serverText } from "../../../i18n/server";
import { wordsOf } from "../../../i18n/words";

const MED = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";
const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
const EVENING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1002";
const NOON = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1003";
const GONE = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1004";
// Evening first in sort order, to show passes read in the passes' order, not by time.
const PASSES = [
  { id: EVENING, name: "Evening", time: "20:00", sortOrder: 2 },
  { id: MORNING, name: "Morning", time: "08:00", sortOrder: 0 },
  { id: NOON, name: "Lunch", time: "12:00", sortOrder: 1 },
];

describe("schedule wording", () => {
  it("joins times with commas and a last 'and'", () => {
    expect(listText([])).toBe("");
    expect(listText(["a"])).toBe("a");
    expect(listText(["a", "b", "c"])).toBe("a, b and c");
    expect(scheduleText({ type: "scheduled", slots: [{ time: "08:00" }] })).toBe("8:00");
    expect(scheduleText({ type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] })).toBe(
      "8:00 and 20:00",
    );
    expect(
      scheduleText({ type: "scheduled", slots: [{ time: "08:00" }, { time: "14:00" }, { time: "21:00" }] }),
    ).toBe("8:00, 14:00 and 21:00");
  });
  it("reads passes by name in the passes' order, then times of their own", () => {
    const schedule = {
      type: "scheduled" as const,
      slots: [{ time: "21:00" }, { passId: EVENING }, { time: "14:00" }, { passId: MORNING }],
    };
    expect(scheduleText(schedule, PASSES)).toBe("Morning, Evening, 14:00 and 21:00");
    expect(
      scheduleText({ type: "scheduled", slots: [{ passId: MORNING }, { passId: EVENING }] }, PASSES),
    ).toBe("Morning and Evening");
  });
  it("shows a slot's amount only when it differs from the usual dose", () => {
    const schedule = {
      type: "scheduled" as const,
      slots: [
        { passId: MORNING, amount: "1000 mg" },
        { passId: EVENING, amount: "500 mg" },
        { time: "14:00", amount: "2 tablets" },
      ],
    };
    expect(scheduleText(schedule, PASSES, "500 mg")).toBe("Morning (1000 mg), Evening and 14:00 (2 tablets)");
    expect(scheduleText(schedule, PASSES)).toBe("Morning (1000 mg), Evening (500 mg) and 14:00 (2 tablets)");
  });
  it("leaves out a pass this device doesn't know", () => {
    expect(scheduleText({ type: "scheduled", slots: [{ passId: GONE }, { time: "14:00" }] }, PASSES)).toBe(
      "14:00",
    );
    expect(scheduleText({ type: "scheduled", slots: [{ passId: GONE }] }, PASSES)).toBe("Every day");
  });
  it("says as needed, with the maximum when there is one", () => {
    expect(scheduleText({ type: "asNeeded", maxPerDay: 4 })).toBe("As needed, up to 4 in 24 hours");
    expect(scheduleText({ type: "asNeeded" })).toBe("As needed");
  });
  it("says as needed with a gap, alone or after the maximum, in English and Spanish", () => {
    const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    const both = (schedule: MedicationSchedule) => [
      scheduleText(schedule),
      scheduleText(schedule, [], null, SPANISH),
    ];
    expect(both({ type: "asNeeded" })).toEqual(["As needed", "Según se necesite"]);
    expect(both({ type: "asNeeded", maxPerDay: 4 })).toEqual([
      "As needed, up to 4 in 24 hours",
      "Según se necesite, hasta 4 en 24 horas",
    ]);
    expect(both({ type: "asNeeded", minMinutes: 240 })).toEqual([
      "As needed, at least 4 hours apart",
      "Según se necesite, con al menos 4 horas entre dosis",
    ]);
    expect(both({ type: "asNeeded", minMinutes: 60 })).toEqual([
      "As needed, at least 1 hour apart",
      "Según se necesite, con al menos 1 hora entre dosis",
    ]);
    expect(both({ type: "asNeeded", maxPerDay: 4, minMinutes: 240 })).toEqual([
      "As needed, up to 4 in 24 hours, at least 4 hours apart",
      "Según se necesite, hasta 4 en 24 horas, con al menos 4 horas entre dosis",
    ]);
    expect(both({ type: "asNeeded", maxPerDay: 1, minMinutes: 60 })).toEqual([
      "As needed, up to 1 in 24 hours, at least 1 hour apart",
      "Según se necesite, hasta 1 en 24 horas, con al menos 1 hora entre dosis",
    ]);
  });
  it("says an unknown schedule is unknown, not as needed, in English and Spanish", () => {
    const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    expect(scheduleText({ type: "unknown" })).toBe("Schedule unknown");
    expect(scheduleText({ type: "unknown" }, [], null, SPANISH)).toBe("Horario desconocido");
  });
  it("stores an as-needed gap in whole hours, 1 to 24, and leaves a missing one missing", () => {
    expect(medicationScheduleZSchema.parse({ type: "asNeeded", minMinutes: 240 })).toEqual({
      type: "asNeeded",
      minMinutes: 240,
    });
    expect(medicationScheduleZSchema.parse({ type: "asNeeded", maxPerDay: 3 })).not.toHaveProperty(
      "minMinutes",
    );
    const refusal = (minMinutes: number) =>
      medicationScheduleZSchema
        .safeParse({ type: "asNeeded", minMinutes })
        .error?.issues.map((i) => i.message);
    expect(refusal(0)).toEqual(["At least 1 hour"]);
    expect(refusal(90)).toEqual(["Use whole hours"]);
    expect(refusal(1500)).toEqual(["At most 24 hours"]);
    const spanish = serverText("es", { throwOnMissing: true });
    expect([0, 1500].map((m) => translatedMessage(spanish, refusal(m)?.[0] ?? "", "es"))).toEqual([
      "Al menos 1 hora",
      "24 horas como máximo",
    ]);
  });
  it("keeps an interval's own words for too short and too long an interval", () => {
    const refusal = (everyMinutes: number) =>
      medicationScheduleZSchema
        .safeParse({ type: "interval", everyMinutes, from: "due", startsAt: "2026-11-19T16:00:00Z" })
        .error?.issues.map((i) => i.message);
    expect(refusal(0)).toEqual(["At least every hour"]);
    expect(refusal(1500)).toEqual(["At most every 24 hours"]);
  });
  it("tells as-needed schedules apart by their gap, and records a change of gap", () => {
    const gap = (minMinutes?: number): MedicationSchedule =>
      minMinutes ? { type: "asNeeded", maxPerDay: 4, minMinutes } : { type: "asNeeded", maxPerDay: 4 };
    expect(sameSchedule(gap(240), gap(240))).toBe(true);
    expect(sameSchedule(gap(), gap())).toBe(true);
    expect(sameSchedule(gap(240), gap(360))).toBe(false);
    expect(sameSchedule(gap(240), gap())).toBe(false);
    expect(sameSchedule(gap(), gap(240))).toBe(false);
    const med = (schedule: MedicationSchedule) =>
      ({ name: "Ibuprofen", schedule, status: "current" }) as unknown as MedicationContent;
    expect(medicationChange(med(gap(240)), med(gap(360)))).toEqual({
      change: "changed",
      fields: ["schedule"],
      before: { schedule: gap(240) },
      after: { schedule: gap(360) },
    });
    expect(medicationChange(med(gap(240)), med(gap(240)))).toBeNull();
  });
  it("reads an interval with its anchor, and its amount when it differs from the usual dose", () => {
    const every = (from: "due" | "given", everyMinutes: number, amount?: string) => ({
      type: "interval" as const,
      everyMinutes,
      from,
      startsAt: "2026-03-02T16:00:00.000Z",
      ...(amount ? { amount } : {}),
    });
    expect(scheduleText(every("due", 240))).toBe("Every 4 hours, from the due time");
    expect(scheduleText(every("given", 60))).toBe("Every hour, from when given");
    expect(scheduleText(every("given", 360, "500 mg"))).toBe("Every 6 hours, from when given (500 mg)");
    expect(scheduleText(every("due", 480, "2 tablets"), PASSES, "1 tablet")).toBe(
      "Every 8 hours, from the due time (2 tablets)",
    );
    expect(scheduleText(every("due", 480, "1 tablet"), PASSES, "1 tablet")).toBe(
      "Every 8 hours, from the due time",
    );
  });
  it("notes the recipient's zone only when the device is elsewhere", () => {
    expect(scheduleZoneNote("America/Los_Angeles", "America/Los_Angeles")).toBeNull();
    expect(scheduleZoneNote(null, "America/Los_Angeles")).toBeNull();
    expect(scheduleZoneNote("America/New_York", "America/Los_Angeles")).toBe("Times are in New York time");
  });
  it("names the recipient's place for their zone, else the zone's city (B-2498)", () => {
    const home = { timeZone: "America/New_York", place: "Springfield, OR" };
    expect(scheduleZoneNote("America/New_York", "America/Los_Angeles", undefined, home)).toBe(
      "Times are in Springfield, OR time",
    );
    expect(scheduleZoneNote("America/Chicago", "America/Los_Angeles", undefined, home)).toBe(
      "Times are in Chicago time",
    );
    expect(
      scheduleZoneNote("America/New_York", "America/Los_Angeles", undefined, { ...home, place: null }),
    ).toBe("Times are in New York time");
  });
});

describe("medication wording", () => {
  it("puts the strength after the name", () => {
    expect(medicationTitle({ name: "Lisinopril", strength: "10 mg" })).toBe("Lisinopril 10 mg");
    expect(medicationTitle({ name: "Lisinopril", strength: " " })).toBe("Lisinopril");
    expect(medicationTitle({ name: "Lisinopril", strength: null })).toBe("Lisinopril");
  });
  it("shortens a name to what the timeline and the dose screens say", () => {
    const short = (name: string, lines: { name?: string; strength?: string }[], per?: string) =>
      shortMedicationName({ name, ingredients: { lines, ...(per && { per }) } });
    expect(short("Lisinopril", [{ strength: "10 mg" }])).toBe("Lisinopril 10 mg");
    // What a plain one's amount is for stays: 250 mg alone would be another strength.
    expect(short("Amoxicillin", [{ strength: "250 mg" }], "5 mL")).toBe("Amoxicillin 250 mg/5 mL");
    expect(
      short("Hydrocodone-acetaminophen", [
        { name: "acetaminophen", strength: "325 mg" },
        { name: "hydrocodone", strength: "5 mg" },
      ]),
    ).toBe("Hydrocodone-acetaminophen 5-325 mg");
    expect(short("Daytime Cold", [{ name: "acetaminophen", strength: "325 mg" }], "15 mL")).toBe(
      "Daytime Cold",
    );
    expect(shortMedicationName({ name: "Iron", ingredients: null })).toBe("Iron");
  });
  it("tells two of one short name apart by what differs, and leaves every other as it is", () => {
    type Lines = { name?: string; strength?: string }[];
    const names = (...medicines: [name: string, lines: Lines, per?: string][]) =>
      toldApart(
        medicines.map(([name, lines, per], i) => ({
          id: String(i),
          name,
          ingredients: { lines, ...(per && { per }) },
        })),
      ).map((m) => chosenMedicationName(m));
    const cold = (strength: string): Lines => [
      { name: "guaifenesin", strength: "200 mg" },
      { name: "acetaminophen", strength },
    ];
    expect(names(["Cold", cold("325 mg")], ["cold", cold("650 mg")], ["Thin", cold("1 mg")])).toEqual([
      "Cold (Acetaminophen 325 mg)",
      "cold (Acetaminophen 650 mg)",
      "Thin",
    ]);
    expect(names(["Cold", cold("325 mg")], ["Cold", [{ name: "zinc" }]])).toEqual([
      "Cold (Guaifenesin 200 mg)",
      "Cold (Zinc)",
    ]);
    // Only what the amounts are for differs.
    expect(
      names(
        ["Cold", [{ name: "zinc", strength: "5 mg" }], "5 mL"],
        ["Cold", [{ name: "zinc", strength: "5 mg" }], "15 mL"],
      ),
    ).toEqual(["Cold (Zinc 5 mg/5 mL)", "Cold (Zinc 5 mg/15 mL)"]);
    expect(names(["Warfarin", [{ strength: "2 mg" }]], ["Warfarin", [{ strength: "5 mg" }]])).toEqual([
      "Warfarin 2 mg",
      "Warfarin 5 mg",
    ]);
    expect(names(["Cold", cold("325 mg")], ["Cold", cold("325 mg")])).toEqual(["Cold", "Cold"]);
    // A liquid's amount never goes without what it is for, whatever else differs.
    const zinc = (strength: string): Lines => [{ name: "zinc", strength }];
    expect(names(["Cold", zinc("100 mg"), "5 mL"], ["Cold", zinc("200 mg"), "5 mL"])).toEqual([
      "Cold (Zinc 100 mg/5 mL)",
      "Cold (Zinc 200 mg/5 mL)",
    ]);
    expect(
      names(["Cold", zinc("5 mg"), "5 mL"], ["Cold", zinc("5 mg"), "15 mL"], ["Cold", [{ name: "iron" }]]),
    ).toEqual(["Cold (Zinc 5 mg/5 mL)", "Cold (Zinc 5 mg/15 mL)", "Cold (Iron)"]);
    // One ingredient is enough, however long the lists; one that holds nothing of its own says how many.
    const many = (...last: Lines): Lines => [
      ...["biotin", "folate", "iodine", "niacin"].map((name) => ({ name, strength: "1 mg" })),
      ...last,
    ];
    expect(names(["Multi", many()], ["Multi", many({ name: "iron", strength: "18 mg" })])).toEqual([
      "Multi (4 ingredients)",
      "Multi (Iron 18 mg)",
    ]);
    // Where nobody chooses (the timeline, a round's title) the name stays short.
    const [one] = toldApart(
      ["325 mg", "650 mg"].map((strength) => ({
        id: strength,
        name: "Cold",
        ingredients: { lines: cold(strength) },
      })),
    );
    expect(passTitle({ name: null, slots: [{ medication: one! }] })).toBe("Cold");
  });
  it("summarises form, dose and schedule, leaving out what's missing", () => {
    expect(
      medicationSummaryLine({
        form: "tablet",
        dose: "1 tablet",
        schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
      }),
    ).toBe("Tablet · 1 tablet · 8:00 and 20:00");
    expect(
      medicationSummaryLine(
        {
          form: "tablet",
          dose: "1 tablet",
          schedule: {
            type: "scheduled",
            slots: [{ passId: MORNING, amount: "2 tablets" }, { passId: EVENING }],
          },
        },
        PASSES,
      ),
    ).toBe("Tablet · 1 tablet · Morning (2 tablets) and Evening");
    expect(
      medicationSummaryLine({ form: null, dose: "", schedule: { type: "asNeeded", maxPerDay: 4 } }),
    ).toBe("As needed, up to 4 in 24 hours");
    const unset = { form: "tablet", dose: "1 tablet", schedule: { type: "unknown" } } as const;
    expect(medicationSummaryLine(unset)).toBe("Tablet · 1 tablet · Schedule unknown");
    expect(medicationSummaryLine(unset, [], undefined, { schedule: false })).toBe("Tablet · 1 tablet");
  });
  it("formats a calendar day without shifting it", () => {
    expect(formatDate("2026-11-10", "en-US")).toBe("Nov 10, 2026");
    expect(formatDate("2026-01-01", "en-US")).toBe("Jan 1, 2026");
    expect(formatDate("not a day", "en-US")).toBe("not a day");
  });
  it("builds the date formatter once per locale and reuses it (B-798)", () => {
    const spy = vi.spyOn(Intl, "DateTimeFormat");
    try {
      // A locale no other case uses, so the first call builds its formatter here.
      expect(formatDate("2026-11-10", "en-GB")).toBe("10 Nov 2026");
      expect(spy).toHaveBeenCalledTimes(1);
      expect(formatDate("2026-01-01", "en-GB")).toBe("1 Jan 2026");
      expect(stoppedText({ status: "completed", stoppedOn: "2026-11-10", stopReason: null }, "en-GB")).toBe(
        "Completed 10 Nov 2026",
      );
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
  it("says when and why a medication stopped", () => {
    expect(stoppedText({ status: "current", stoppedOn: null, stopReason: null })).toBeNull();
    expect(stoppedText({ status: "completed", stoppedOn: "2026-11-10", stopReason: null }, "en-US")).toBe(
      "Completed Nov 10, 2026",
    );
    expect(
      stoppedText({ status: "discontinued", stoppedOn: "2026-11-02", stopReason: "sideEffects" }, "en-US"),
    ).toBe("Discontinued Nov 2, 2026 · Side effects");
    expect(stoppedText({ status: "completed", stoppedOn: null, stopReason: null })).toBe(
      "Completed, date unknown",
    );
    expect(stoppedText({ status: "discontinued", stoppedOn: null, stopReason: "sideEffects" })).toBe(
      "Discontinued, date unknown · Side effects",
    );
  });
});

describe("dose wording", () => {
  it("says what happened, with the amount given", () => {
    expect(doseText({ status: "given", amount: "1 tablet" })).toBe("Given 1 tablet");
    expect(doseText({ status: "given", amount: null })).toBe("Given");
    expect(doseText({ status: "skipped", amount: "1 tablet" })).toBe("Skipped");
    expect(doseText({ status: "refused" })).toBe("Refused");
  });
  it("names the slot a dose answers", () => {
    expect(doseSlotText({ scheduledFor: "08:00" })).toBe("8:00 dose");
    expect(doseSlotText({ scheduledFor: null })).toBeNull();
  });
});

describe("change wording", () => {
  it("says a refill, the fill before it, and what isn't known left out, in both languages", () => {
    const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    const before = {
      lastFilledOn: "2026-11-20",
      quantity: "30 tablets",
      refillsLeft: 3,
      rxNumber: "1234567",
    };
    const after = { lastFilledOn: "2026-12-20", quantity: "30 tablets", refillsLeft: 2, rxNumber: "1234567" };
    const refill = { medicationId: MED, change: "refilled" as const, before, after };
    const SAVED = "2026-12-20T18:00:00.000Z";
    expect(changeText(refill, [], undefined, SAVED)).toBe("Refilled Dec 20: 30 tablets, 2 refills left");
    expect(refillBeforeText(refill, undefined, SAVED)).toBe(
      "Before: filled Nov 20, 30 tablets, 3 refills left, Rx 1234567",
    );
    expect(changeText(refill, [], SPANISH, SAVED)).toBe(
      "Se resurtió el 20 dic: 30 tablets, quedan 2 resurtidos",
    );
    expect(refillBeforeText(refill, SPANISH, SAVED)).toBe(
      "Antes: surtido el 20 nov, 30 tablets, quedan 3 resurtidos, receta 1234567",
    );
    // A day of another year than the save's says its year; a calendar day, whatever the zone.
    expect(changeText(refill, [], undefined, "2027-01-02T03:00:00.000Z")).toBe(
      "Refilled Dec 20, 2026: 30 tablets, 2 refills left",
    );

    // The day wasn't read: the stored one is the fill before's, never said as this one's.
    const noDay = { ...refill, after: { ...before, refillsLeft: 2, rxNumber: "7654321" } };
    expect(changeText(noDay, [], undefined, SAVED)).toBe(
      "Refilled, date not known: 30 tablets, 2 refills left",
    );
    expect(changeText(noDay, [], SPANISH, SAVED)).toBe(
      "Se resurtió, fecha desconocida: 30 tablets, quedan 2 resurtidos",
    );

    const bare = { lastFilledOn: null, quantity: null, refillsLeft: null, rxNumber: null };
    const first = { ...refill, before: bare, after: { ...bare, lastFilledOn: "2026-12-20" } };
    expect(changeText(first, [], undefined, SAVED)).toBe("Refilled Dec 20");
    expect(refillBeforeText(first, undefined, SAVED)).toBeNull();
    expect(refillBeforeText({ medicationId: MED, change: "resumed" })).toBeNull();

    // Saved with an edit, the refill is one more part after it.
    expect(
      changeText(
        {
          medicationId: MED,
          change: "changed",
          fields: ["dose"],
          before: { dose: "1 tablet", ...before },
          after: { dose: "2 tablets", ...after },
        },
        [],
        undefined,
        SAVED,
      ),
    ).toBe("Changed dose 1 tablet → 2 tablets; refilled Dec 20: 30 tablets, 2 refills left");
    // Its medication deleted, the fill is stripped: it still says what it was.
    expect(changeText({ medicationId: MED, change: "refilled", before: {}, after: {} })).toBe(
      "Refilled, date not known",
    );
  });
  it("says started and resumed", () => {
    expect(changeText({ medicationId: MED, change: "started", after: { name: "Lisinopril" } })).toBe(
      "Started",
    );
    expect(changeText({ medicationId: MED, change: "resumed" })).toBe("Resumed");
  });
  it("says what changed, before and after", () => {
    expect(
      changeText({
        medicationId: MED,
        change: "changed",
        fields: ["strength"],
        before: { strength: "5 mg" },
        after: { strength: "10 mg" },
      }),
    ).toBe("Changed strength 5 mg → 10 mg");
    expect(
      changeText({
        medicationId: MED,
        change: "changed",
        fields: ["dose", "schedule", "form", "directions"],
        before: {
          dose: "1 tablet",
          schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
          form: "tablet",
          directions: null,
        },
        after: {
          dose: "2 tablets",
          schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
          form: "capsule",
          directions: "With food",
        },
      }),
    ).toBe(
      "Changed dose 1 tablet → 2 tablets, form tablet → capsule, directions none → With food; added 20:00",
    );
  });
  it("names the passes a schedule edit added and removed, and amounts that changed", () => {
    const at = (...slots: ({ passId: string; amount?: string } | { time: string; amount?: string })[]) => ({
      type: "scheduled" as const,
      slots,
    });
    const scheduleChange = (before: ReturnType<typeof at>, after: ReturnType<typeof at>) =>
      changeText(
        {
          medicationId: MED,
          change: "changed",
          fields: ["schedule"],
          before: { schedule: before },
          after: { schedule: after },
        },
        PASSES,
      );
    expect(scheduleChange(at({ passId: MORNING }), at({ passId: MORNING }, { passId: EVENING }))).toBe(
      "Added to Evening",
    );
    expect(
      scheduleChange(
        at({ passId: MORNING, amount: "500 mg" }, { time: "21:00" }),
        at({ passId: MORNING, amount: "1000 mg" }, { passId: EVENING, amount: "500 mg" }, { passId: NOON }),
      ),
    ).toBe("Added to Lunch and Evening (500 mg); removed 21:00; Morning amount 500 mg → 1000 mg");
    expect(scheduleChange(at({ passId: MORNING }, { passId: EVENING }), at({ time: "08:00" }))).toBe(
      "Added 8:00; removed from Morning and Evening",
    );
    expect(scheduleChange(at({ time: "14:00", amount: "2 tablets" }), at({ time: "14:00" }))).toBe(
      "14:00 amount 2 tablets → usual dose",
    );
    expect(scheduleChange(at({ passId: GONE }), at({ passId: MORNING }))).toBe(
      "Added to Morning; removed from a med time",
    );
    // A switch to as needed reads as the whole schedule, before and after.
    expect(
      changeText(
        {
          medicationId: MED,
          change: "changed",
          fields: ["schedule"],
          before: { schedule: at({ passId: MORNING }, { passId: EVENING }) },
          after: { schedule: { type: "asNeeded", maxPerDay: 2 } },
        },
        PASSES,
      ),
    ).toBe("Changed schedule Morning and Evening → As needed, up to 2 in 24 hours");
    expect(scheduleChangeParts({ type: "asNeeded" }, at({ passId: MORNING }))).toBeNull();
  });
  it("names a deleted pass, its name cleared by the delete, Removed med time (data-rights)", () => {
    const scrubbed = PASSES.map((p) => (p.id === MORNING ? { ...p, name: "" } : p));
    const at = (...slots: ({ passId: string } | { time: string })[]) => ({
      type: "scheduled" as const,
      slots,
    });
    expect(scheduleText(at({ passId: MORNING }, { time: "14:00" }), scrubbed)).toBe(
      `${REMOVED_PASS} and 14:00`,
    );
    expect(scheduleChangeParts(at({ passId: MORNING }), at({ passId: EVENING }), scrubbed)).toEqual([
      "added to Evening",
      `removed from ${REMOVED_PASS}`,
    ]);
  });
  it("adds a schedule edit to a restart", () => {
    expect(
      changeText(
        {
          medicationId: MED,
          change: "resumed",
          fields: ["schedule"],
          before: { schedule: { type: "scheduled", slots: [{ passId: MORNING }] } },
          after: { schedule: { type: "scheduled", slots: [{ passId: EVENING }] } },
        },
        PASSES,
      ),
    ).toBe("Resumed; added to Evening; removed from Morning");
  });
  it("says how it stopped, with the reason for a discontinue", () => {
    expect(
      changeText({
        medicationId: MED,
        change: "stopped",
        stopStatus: "discontinued",
        stopReason: "sideEffects",
      }),
    ).toBe("Discontinued: side effects");
    expect(changeText({ medicationId: MED, change: "stopped", stopStatus: "completed" })).toBe("Completed");
    expect(
      changeText({
        medicationId: MED,
        change: "stopped",
        stopStatus: "discontinued",
        stopReason: "ineffective",
        fields: ["dose"],
        before: { dose: "1 tablet" },
        after: { dose: "2 tablets" },
      }),
    ).toBe("Discontinued: not working; changed dose 1 tablet → 2 tablets");
  });
});

describe("Today wording", () => {
  const medication = { name: "Metformin", strength: "500 mg" };
  const LA = "America/Los_Angeles";

  it("says a slot's state, with the time a dose was given in the recipient's zone", () => {
    expect(slotStateText({ state: "due", dose: null }, LA)).toBe("Due");
    expect(slotStateText({ state: "overdue", dose: null }, LA)).toBe("Overdue");
    expect(slotStateText({ state: "upcoming", dose: null }, LA)).toBe("Later");
    expect(slotStateText({ state: "missed", dose: null }, LA)).toBe("Not recorded");
    const dose = {
      id: "d",
      occurredAt: "2026-11-19T16:05:00Z",
      details: { medicationId: "m", status: "given" as const },
    };
    expect(slotStateText({ state: "given", dose }, LA)).toBe("Given 8:05");
    expect(slotStateText({ state: "given", dose }, "America/New_York")).toBe("Given 11:05");
    expect(slotStateText({ state: "refused", dose }, LA)).toBe("Refused");
  });

  it("counts as-needed doses", () => {
    expect(asNeededCountText({ count: 2, max: 4 })).toBe("2 of 4 in the last 24 hours");
    expect(asNeededCountText({ count: 1, max: null })).toBe("1 in the last 24 hours");
    expect(asNeededCountText({ count: 0, max: null })).toBe("None in the last 24 hours");
  });

  it("puts yesterday's missed doses on one line", () => {
    expect(missedText([])).toBeNull();
    expect(
      missedText([
        { medication, time: "08:00" },
        { medication: { name: "Lisinopril", strength: "10 mg" }, time: "20:00" },
      ]),
    ).toBe("Not recorded yesterday: Metformin 500 mg at 8:00 and Lisinopril 10 mg at 20:00");
  });

  it("words a double dose and an as-needed medication past its maximum", () => {
    const at = (occurredAt: string) => ({ id: occurredAt, occurredAt, details: {} as never });
    const given = { state: "given" as const, dose: at("2026-11-19T16:00:00Z") };
    expect(extraDoseText({ ...given, extra: [at("2026-11-19T16:20:00Z")] }, LA)).toBe(
      "Given twice: 8:00 and 8:20",
    );
    expect(
      extraDoseText({ ...given, extra: [at("2026-11-19T16:40:00Z"), at("2026-11-19T16:20:00Z")] }, LA),
    ).toBe("Given 3 times: 8:00, 8:20 and 8:40");
    expect(extraDoseText({ ...given, extra: [] }, LA)).toBeNull();
    const givenAt = ["2026-11-19T16:00:00Z", "2026-11-19T20:00:00Z", "2026-11-20T00:00:00Z"];
    expect(overMaxText({ count: 3, max: 2, extra: [givenAt[2]], givenAt }, LA)).toBe(
      "Given 3 times in the last 24 hours (most 2): 8:00, 12:00 and 16:00",
    );
    expect(overMaxText({ count: 2, max: 2, extra: [], givenAt: givenAt.slice(0, 2) }, LA)).toBeNull();
  });

  it("words the warnings and due slots", () => {
    expect(
      doseWarningText({ type: "alreadyGiven", time: "08:00", givenAt: "2026-11-19T16:05:00Z" }, LA),
    ).toBe("The 8:00 dose was already given at 8:05.");
    expect(doseWarningText({ type: "overMax", count: 4, max: 4 }, LA)).toBe(
      "4 of 4 already given in the last 24 hours, the maximum.",
    );
    expect(dueSlotLabel({ medication, time: "20:00", state: "due" })).toBe("Metformin 500 mg · 20:00 dose");
    expect(dueSlotLabel({ medication, time: "08:00", state: "overdue" })).toBe(
      "Metformin 500 mg · 8:00 dose, overdue",
    );
  });
});

describe("pass wording", () => {
  const slots = [
    { medication: { name: "Metformin", strength: "500 mg" } },
    { medication: { name: "Lisinopril" } },
  ];
  const pass = {
    name: "Morning",
    time: "08:00",
    slots,
    open: [slots[1]],
    state: "due" as const,
    partly: true,
  };

  it("names a pass, or a time of its own by its medication", () => {
    expect(passTitle(pass)).toBe("Morning");
    expect(passTitle({ name: null, slots: slots.slice(0, 1) })).toBe("Metformin 500 mg");
    expect(passLoggedLabel(pass)).toBe("Morning logged");
    expect(givenAllLabel(pass)).toBe("Given all: Morning, 8:00");
  });

  it("offers a due pass as one tap, with how many are left", () => {
    expect(givePassText(pass)).toBe("Give morning meds (1)");
    expect(givePassText({ ...pass, name: "Lunch Meds" })).toBe("Give lunch meds (1)");
    expect(givePassText({ name: null, slots: slots.slice(0, 1), open: slots.slice(0, 1) })).toBe(
      "Give Metformin 500 mg (1)",
    );
  });

  it("says a pass's state, and what's left while it's partly done", () => {
    expect(passStateText(pass)).toBe("Due · 1 left");
    expect(passStateText({ ...pass, partly: false, state: "overdue" })).toBe("Overdue");
    expect(passStateText({ ...pass, partly: false, state: "upcoming" })).toBe("Later");
    expect(passStateText({ ...pass, partly: false, state: "done", open: [] })).toBe("Done");
  });

  it("says who logged it", () => {
    const names: Record<string, string> = { ann: "Ann", me: "you" };
    const nameOf = (id: string) => names[id] ?? "Former member";
    expect(passLoggedText({ ...pass, loggedBy: [] }, nameOf)).toBeNull();
    expect(passLoggedText({ ...pass, loggedBy: [{ userId: "ann" }] }, nameOf)).toBe("Ann logged 1 of 2");
    expect(
      passLoggedText({ ...pass, open: [], loggedBy: [{ userId: "ann" }, { userId: "me" }] }, nameOf),
    ).toBe("Ann and you logged 2 of 2");
    expect(medicationCountText(1)).toBe("1 medication");
    expect(medicationCountText(3)).toBe("3 medications");
  });
});

describe("passMovedText (check-migration slice 11)", () => {
  it("says a pass's move as one line, in the app's 24-hour times, with no medication", () => {
    const moved = { change: "passMoved" as const, passId: NOON, passName: "Lunch", medicationIds: [MED] };
    expect(passMovedText({ ...moved, beforeTime: "08:00", afterTime: "08:30" })).toBe(
      "Lunch moved 8:00 → 8:30",
    );
    expect(passMovedText({ ...moved, beforeTime: "12:00", afterTime: "12:30" })).toBe(
      "Lunch moved 12:00 → 12:30",
    );
  });
});

describe("the medication sentences follow the clock (B-2079)", () => {
  const US = wordsOf(serverText("en"), "en", "en-US");
  const plain = (text: string | null | undefined) => (text ?? "").replaceAll("\u202f", " ");
  const given = "2026-11-19T20:05:00.000Z";
  const slot = (time: string) => ({ time, state: "due" as const, medication: { name: "Metformin" } });
  const slots = [{ time: "08:00" }, { time: "20:00" }];
  const moved = { change: "passMoved" as const, passId: NOON, passName: "Lunch", medicationIds: [MED] };

  it("reads AM or PM with en-US words, and as before with none", () => {
    const both = (
      none: string | null | undefined,
      us: string | null | undefined,
      before: string,
      after: string,
    ) => {
      expect(none).toBe(before);
      expect(plain(us)).toBe(after);
    };
    both(
      scheduleText({ type: "scheduled", slots }),
      scheduleText({ type: "scheduled", slots }, [], null, US),
      "8:00 and 20:00",
      "8:00 AM and 8:00 PM",
    );
    both(
      doseSlotText({ scheduledFor: "20:00" }),
      doseSlotText({ scheduledFor: "20:00" }, US),
      "20:00 dose",
      "8:00 PM dose",
    );
    const before = { type: "scheduled" as const, slots: [{ time: "08:00" }] };
    const after = { type: "scheduled" as const, slots: [{ time: "08:00" }, { time: "14:00" }] };
    both(
      scheduleChangeParts(before, after)?.join(),
      scheduleChangeParts(before, after, [], US)?.join(),
      "added 14:00",
      "added 2:00 PM",
    );
    both(
      passMovedText({ ...moved, beforeTime: "08:00", afterTime: "20:30" }),
      passMovedText({ ...moved, beforeTime: "08:00", afterTime: "20:30" }, US),
      "Lunch moved 8:00 → 20:30",
      "Lunch moved 8:00 AM → 8:30 PM",
    );
    both(
      missedText([slot("20:00")]),
      missedText([slot("20:00")], US),
      "Not recorded yesterday: Metformin at 20:00",
      "Not recorded yesterday: Metformin at 8:00 PM",
    );
    both(
      dueSlotLabel(slot("20:00")),
      dueSlotLabel(slot("20:00"), US),
      "Metformin · 20:00 dose",
      "Metformin · 8:00 PM dose",
    );
    both(
      givenAllLabel({ name: "Evening", slots: [], time: "20:00" }),
      givenAllLabel({ name: "Evening", slots: [], time: "20:00" }, US),
      "Given all: Evening, 20:00",
      "Given all: Evening, 8:00 PM",
    );
    const warning = { type: "alreadyGiven" as const, time: "20:00", givenAt: given };
    expect(doseWarningText(warning, "UTC")).toContain("20:05");
    expect(plain(doseWarningText(warning, "UTC", US))).toContain("8:05 PM");
    expect(clockAt(given, "UTC")).toBe("20:05");
    expect(plain(clockAt(given, "UTC", US))).toBe("8:05 PM");
    expect(
      plain(slotStateText({ state: "given", dose: { occurredAt: given } } as never, "UTC", US)),
    ).toContain("8:05 PM");
  });
});

describe("a medication's ingredients beside its name", () => {
  const of = (name: string, ...names: string[]) => ({
    name,
    ingredients: { lines: names.map((one) => ({ name: one, strength: "1 mg" })) },
  });
  const many = (count: number) =>
    of("Daily Multi", ...Array.from({ length: count }, (_, i) => `vitamin ${i}`));

  it("sums them up for a list: the names, or how many", () => {
    expect(ingredientSummary(many(5))).toBe("Vitamin 0, Vitamin 1, Vitamin 2, Vitamin 3, Vitamin 4");
    expect(ingredientSummary(many(6))).toBe("6 ingredients");
    expect(ingredientSummary(of("Zinc-iron", "zinc", "iron"))).toBeNull();
    const plain = { name: "Lisinopril", ingredients: { lines: [{ strength: "10 mg" }] } };
    expect([ingredientSummary(plain), ingredientSummary({ ...plain, ingredients: null })]).toEqual([
      null,
      null,
    ]);
  });

  it("shows none where the title says it all already", () => {
    expect(shownIngredients(of("Zinc-iron", "zinc", "iron"))).toHaveLength(2);
    expect(shownIngredients(of("Zinc", "zinc"))).toEqual([]);
    expect(shownIngredients({ name: "Zinc", ingredients: { lines: [{ strength: "11 mg" }] } })).toEqual([]);
    expect(ingredientsText(of("Zinc", "zinc"))).toBeNull();
    const nameless = { per: "5 mL", lines: [{ strength: "250 mg" }] };
    expect(ingredientsText({ name: "Zinc", ingredients: nameless })).toBe("250 mg · Amounts per 5 mL");
    const per = { ...of("Zinc", "zinc").ingredients, per: "1 tablet" };
    expect(ingredientsText({ name: "Zinc", ingredients: per })).toBe("Zinc 1 mg · Amounts per 1 tablet");
  });

  it("says a printed serving in the reader's language where it knows the unit, else as printed", () => {
    const es = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    const said = (per: string) => ingredientsPerText({ per, lines: [] }, es);
    expect(said("1 tablet")).toBe("Cantidades por 1 tableta");
    expect(said("One tablet")).toBe("Cantidades por 1 tableta");
    expect(said("2 Gummies")).toBe("Cantidades por 2 gomitas");
    expect(said("1/2 teaspoon")).toBe("Cantidades por 1/2 cucharadita");
    expect(said("1 tablet (5 g)")).toBe("Cantidades por 1 tablet (5 g)");
  });
});
