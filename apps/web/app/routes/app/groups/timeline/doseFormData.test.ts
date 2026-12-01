import { describe, expect, it } from "vitest";
import {
  doseFromForm,
  dosePatchFromForm,
  doseSheetOptions,
  doseSheetRounds,
  DOSE_STATUS_OPTIONS,
  NEW_MEDICATION_OPTION,
  parseDoseOption,
  quickAddFromForm,
} from "./doseFormData";
import type { DoseSlot, MedicationSchedule } from "@caretook/data/schema";
import { passKeyOf } from "@caretook/data/schema";

const M = "11111111-2222-4333-8444-555555555555";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

describe("doseFromForm", () => {
  it("reads a new dose, with the time in UTC", () => {
    expect(
      doseFromForm(
        form({
          medicationId: M,
          status: "given",
          amount: " 1 tablet ",
          scheduledFor: "08:00",
          note: "",
          occurredAt: "2026-11-17T08:05:00-08:00[America/Los_Angeles]",
        }),
      ),
    ).toEqual({
      medicationId: M,
      status: "given",
      amount: "1 tablet",
      scheduledFor: "08:00",
      passId: null,
      note: null,
      occurredAt: "2026-11-17T16:05:00.000Z",
    });
  });

  it("reads a slot's pass with the slot only", () => {
    const PASS = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
    expect(doseFromForm(form({ medicationId: `${M}@08:00`, status: "given", passId: PASS }))).toMatchObject({
      medicationId: M,
      scheduledFor: "08:00",
      passId: PASS,
    });
    expect(doseFromForm(form({ medicationId: M, status: "given", passId: PASS })).passId).toBeNull();
  });

  it("leaves blanks null and an unreadable time empty, for the write to refuse", () => {
    const dose = doseFromForm(form({ medicationId: M, status: "skipped", occurredAt: "soon" }));
    expect(dose).toMatchObject({ amount: null, scheduledFor: null, note: null, occurredAt: "" });
  });
});

describe("dosePatchFromForm", () => {
  it("reads an edit, clearing a blank amount", () => {
    expect(
      dosePatchFromForm(
        form({
          status: "refused",
          amount: "",
          note: "Spat it out",
          occurredAt: "2026-11-17T20:00:00-08:00[America/Los_Angeles]",
        }),
      ),
    ).toEqual({
      status: "refused",
      amount: null,
      note: "Spat it out",
      occurredAt: "2026-11-18T04:00:00.000Z",
    });
  });
});

describe("DOSE_STATUS_OPTIONS", () => {
  it("offers given, skipped and refused, in that order", () => {
    expect(DOSE_STATUS_OPTIONS.map((o) => o.label)).toEqual(["Given", "Skipped", "Refused"]);
  });
});

describe("doseSheetOptions", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const B = "bbbbbbbb-2222-4333-8444-555555555555";
  const choices = [
    { id: B, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
    { id: A, name: "Metformin", strength: "500 mg", dose: "2 tablets" },
  ];
  const slot = (id: string, time: string, state: "due" | "overdue" | "upcoming" | "given") =>
    ({ medication: { id, schedule: { type: "scheduled", slots: [] } }, time, state }) as unknown as DoseSlot;

  it("lists due slots first, then every medication, then + New medication", () => {
    const { options, initial } = doseSheetOptions(
      choices,
      { slots: [slot(A, "08:00", "overdue"), slot(B, "08:00", "given"), slot(A, "20:00", "due")] },
      { medicationId: null, slot: null },
    );
    expect(options.map((o) => [o.value, o.label, o.dose])).toEqual([
      [`${A}@08:00`, "Metformin 500 mg · 8:00 dose, overdue", "2 tablets"],
      [`${A}@20:00`, "Metformin 500 mg · 20:00 dose", "2 tablets"],
      [B, "Lisinopril 10 mg", "1 tablet"],
      [A, "Metformin 500 mg", "2 tablets"],
      [NEW_MEDICATION_OPTION, "+ New medication", null],
    ]);
    expect(initial).toBe(`${A}@08:00`);
    expect(parseDoseOption(`${A}@08:00`)).toEqual({ medicationId: A, slot: "08:00" });
    expect(parseDoseOption(B)).toEqual({ medicationId: B, slot: null });
  });

  it("starts on the slot it was opened for, even one that isn't due", () => {
    const { options, initial } = doseSheetOptions(
      choices,
      { slots: [slot(A, "20:00", "upcoming")] },
      { medicationId: A, slot: "20:00" },
    );
    expect(options[0]).toMatchObject({ value: `${A}@20:00`, label: "Metformin 500 mg · 20:00 dose" });
    expect(initial).toBe(`${A}@20:00`);
    expect(doseSheetOptions(choices, { slots: [] }, { medicationId: B, slot: null }).initial).toBe(B);
  });

  it("leaves out due slots of the rounds shown above it, unless asked for", () => {
    const P = "cccccccc-2222-4333-8444-555555555555";
    const inPass = (id: string, time: string) => ({ ...slot(id, time, "due"), passId: P }) as DoseSlot;
    const due = { slots: [inPass(A, "08:00"), inPass(B, "08:00"), slot(A, "09:00", "due")] };
    const shown = new Set([passKeyOf(due.slots[0]!)]);
    expect(doseSheetOptions(choices, due, { medicationId: null, slot: null }, shown).options[0]?.value).toBe(
      `${A}@09:00`,
    );
    expect(
      doseSheetOptions(choices, due, { medicationId: B, slot: "08:00" }, shown).options.map((o) => o.value),
    ).toEqual([`${B}@08:00`, `${A}@09:00`, B, A, NEW_MEDICATION_OPTION]);
  });

  it("with no current medications, + New medication is the only choice, and the one to start on", () => {
    expect(doseSheetOptions([], { slots: [] }, { medicationId: null, slot: null })).toMatchObject({
      options: [{ value: NEW_MEDICATION_OPTION, label: "+ New medication" }],
      initial: NEW_MEDICATION_OPTION,
    });
  });
});

describe("quickAddFromForm", () => {
  it("reads the new medication's name, dose and type, and its dose without a medication", () => {
    expect(
      quickAddFromForm(
        form({
          medicationId: NEW_MEDICATION_OPTION,
          name: " Ibuprofen ",
          dose: " 2 tablets ",
          type: "otc",
          status: "given",
          amount: "2 tablets",
          note: "",
          occurredAt: "2026-11-17T08:05:00-08:00[America/Los_Angeles]",
        }),
      ),
    ).toEqual({
      medication: { name: " Ibuprofen ", dose: "2 tablets", type: "otc" },
      dose: {
        status: "given",
        amount: "2 tablets",
        scheduledFor: null,
        passId: null,
        note: null,
        occurredAt: "2026-11-17T16:05:00.000Z",
      },
    });
  });

  it("leaves a blank dose and type null, for the write to refuse the type", () => {
    expect(
      quickAddFromForm(form({ medicationId: NEW_MEDICATION_OPTION, status: "given" }))?.medication,
    ).toEqual({
      name: "",
      dose: null,
      type: null,
    });
  });

  it("is null for a medication on the list", () => {
    expect(quickAddFromForm(form({ medicationId: M, status: "given", name: "Stray" }))).toBeNull();
  });
});

describe("an interval slot's moment", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const AT = "2026-11-18T16:00:00.000Z";
  const interval = { type: "interval", everyMinutes: 360, from: "given", startsAt: AT };
  const choices = [{ id: A, name: "Fictional A", strength: null, dose: "1 tablet" }];
  const overdue = { medication: { id: A, schedule: interval }, time: "08:00", state: "overdue", at: AT };

  it("goes with its choice, and back from the form, so the dose keys by it", () => {
    const { options } = doseSheetOptions(
      choices,
      { slots: [overdue as unknown as DoseSlot] },
      {
        medicationId: A,
        slot: "08:00",
      },
    );
    expect(options[0]).toMatchObject({ value: `${A}@08:00@${AT}`, slotAt: AT });
    expect(options[1]).toMatchObject({ value: A, slotAt: null });
    expect(parseDoseOption(options[0]!.value)).toEqual({ medicationId: A, slot: "08:00" });
    const posted = form({ medicationId: options[0]!.value, status: "given", slotAt: AT });
    expect(doseFromForm(posted)).toMatchObject({ medicationId: A, scheduledFor: "08:00", slotAt: AT });
    // Without a slot, no moment.
    expect(doseFromForm(form({ medicationId: A, status: "given", slotAt: AT }))).not.toHaveProperty("slotAt");
  });

  // Every 24 hours from due: at 9:00, yesterday's 10:00 is overdue and today's is still to come.
  const daily = { type: "interval", everyMinutes: 1440, from: "due", startsAt: "2026-11-16T10:00:00.000Z" };
  const at10 = (day: string, state: DoseSlot["state"]) =>
    ({
      medication: { id: A, schedule: daily },
      time: "10:00",
      passId: null,
      amount: null,
      state,
      at: `2026-11-${day}T10:00:00.000Z`,
    }) as unknown as DoseSlot;
  const asked = (slots: DoseSlot[], shown?: ReadonlySet<string>) => {
    const { options, initial } = doseSheetOptions(
      choices,
      { slots },
      { medicationId: A, slot: "10:00" },
      shown,
    );
    return { values: options.filter((o) => o.slot).map((o) => [o.value, o.slotAt]), initial };
  };
  const option = (day: string) => {
    const at = `2026-11-${day}T10:00:00.000Z`;
    return [`${A}@10:00@${at}`, at];
  };

  it("makes two open slots at one clock time two choices, starting on the overdue one", () => {
    const both = [at10("17", "overdue"), at10("18", "upcoming")];
    expect(asked(both)).toEqual({ values: [option("17"), option("18")], initial: option("17")[0] });
    // Whichever comes first, and though its round is shown above.
    const swapped = [...both].reverse();
    expect(asked(swapped, new Set(both.map((s) => passKeyOf(s))))).toEqual({
      values: [option("18"), option("17")],
      initial: option("17")[0],
    });
  });

  it("starts on the first when none is due, and offers the answered one only when none is open", () => {
    const given = at10("17", "given");
    expect(asked([given, at10("18", "upcoming")])).toEqual({
      values: [option("18")],
      initial: option("18")[0],
    });
    expect(asked([given])).toEqual({ values: [option("17")], initial: option("17")[0] });
    expect(asked([])).toEqual({ values: [[`${A}@10:00`, null]], initial: `${A}@10:00` });
  });

  it("is left out for a clock slot", () => {
    const clock = { ...overdue, medication: { id: A, schedule: { type: "scheduled", slots: [] } } };
    const { options } = doseSheetOptions(
      choices,
      { slots: [clock as unknown as DoseSlot] },
      {
        medicationId: null,
        slot: null,
      },
    );
    expect(options[0]).toMatchObject({ value: `${A}@08:00`, slotAt: null });
  });
});

describe("doseFromForm with a slot choice", () => {
  it("reads the medication and the slot from one choice", () => {
    const data = new FormData();
    data.set("medicationId", `${M}@20:00`);
    data.set("status", "given");
    data.set("occurredAt", "2026-11-17T20:05:00-08:00[America/Los_Angeles]");
    expect(doseFromForm(data)).toMatchObject({ medicationId: M, scheduledFor: "20:00" });
  });
});

describe("the rounds of a Med time", () => {
  const A = "aaaaaaaa-2222-4333-8444-555555555555";
  const B = "bbbbbbbb-2222-4333-8444-555555555555";
  const COMFORT = "cccccccc-2222-4333-8444-555555555555";
  const MORNING = "dddddddd-2222-4333-8444-555555555555";
  const PASSES = [
    { id: COMFORT, name: "Comfort" },
    { id: MORNING, name: "Morning" },
  ];
  const interval: MedicationSchedule = {
    type: "interval",
    everyMinutes: 240,
    from: "due",
    startsAt: "2026-11-18T14:00:00.000Z",
    passId: COMFORT,
  };
  const clock: MedicationSchedule = { type: "scheduled", slots: [{ passId: MORNING }] };
  /** A fictional slot at a UTC hour of the day (the recipient's zone is UTC here). */
  const slot = (
    id: string,
    passId: string,
    hour: number,
    state: DoseSlot["state"],
    schedule: MedicationSchedule = interval,
  ) => {
    const time = `${String(hour).padStart(2, "0")}:00`;
    const name = id === A ? "Fictional A" : "Fictional B";
    const at = `2026-11-18T${time}:00.000Z`;
    const dose = state === "given" ? { details: {}, occurredAt: at, createdBy: null } : null;
    const medication = { id, name, strength: null, dose: null, schedule };
    return {
      medication,
      passId,
      day: "2026-11-18",
      time,
      at,
      state,
      amount: null,
      dose,
    } as unknown as DoseSlot;
  };
  const key = (hour: number) => `pass:${COMFORT}@2026-11-18T${String(hour).padStart(2, "0")}:00:00.000Z`;
  const comfort = (hour: number, state: DoseSlot["state"]) =>
    [A, B].map((id) => slot(id, COMFORT, hour, state));
  const shownKeys = (slots: DoseSlot[], passId: string | null) =>
    doseSheetRounds({ slots }, PASSES, passId).map((p) => p.key);

  describe("doseSheetRounds", () => {
    it("shows the asked Med time's due round first, over its done and upcoming ones", () => {
      const morning = slot(A, MORNING, 8, "due", clock);
      const slots = [morning, ...comfort(6, "given"), ...comfort(10, "due"), ...comfort(14, "upcoming")];
      expect(shownKeys(slots, COMFORT)).toEqual([key(10), `pass:${MORNING}`]);
    });

    it("shows the asked Med time's other rounds only when they're due", () => {
      const slots = [...comfort(6, "overdue"), ...comfort(10, "due"), ...comfort(14, "upcoming")];
      expect(shownKeys(slots, COMFORT)).toEqual([key(6), key(10)]);
    });

    it("shows the asked Med time's next round when none is due, else its last", () => {
      expect(shownKeys([...comfort(6, "given"), ...comfort(10, "upcoming")], COMFORT)).toEqual([key(10)]);
      expect(shownKeys([...comfort(6, "given"), ...comfort(10, "given")], COMFORT)).toEqual([key(10)]);
    });

    it("never shows tomorrow's round", () => {
      const tomorrow = comfort(2, "upcoming");
      const due = { slots: comfort(22, "given"), tomorrow };
      expect(doseSheetRounds(due, PASSES, COMFORT).map((p) => p.key)).toEqual([key(22)]);
      expect(doseSheetRounds({ ...due, slots: [] }, PASSES, COMFORT)).toEqual([]);
    });

    it("shows a clock Med time asked for whatever its state, and one not asked for only when due", () => {
      const upcoming = [slot(A, MORNING, 8, "upcoming", clock)];
      expect(shownKeys(upcoming, MORNING)).toEqual([`pass:${MORNING}`]);
      expect(shownKeys(upcoming, null)).toEqual([]);
      expect(shownKeys([slot(A, MORNING, 8, "due", clock)], null)).toEqual([`pass:${MORNING}`]);
    });

    it("keeps a clock Med time's one round when its medication's own schedule is now an interval", () => {
      const own = { ...interval, passId: undefined };
      const slots = [slot(A, MORNING, 8, "due", own), slot(B, MORNING, 8, "due", clock)];
      expect(shownKeys(slots, MORNING)).toEqual([`pass:${MORNING}`]);
    });

    it("shows no doses at a time of their own", () => {
      const own = { ...slot(A, MORNING, 9, "due", clock), passId: null };
      expect(shownKeys([own], null)).toEqual([]);
    });
  });

  describe("doseSheetOptions", () => {
    const choices = [A, B].map((id) => ({
      id,
      name: id === A ? "Fictional A" : "Fictional B",
      strength: null,
      dose: "1 tablet",
    }));
    const none = { medicationId: null, slot: null };
    const dueOptions = (slots: DoseSlot[], shown: string[]) =>
      doseSheetOptions(choices, { slots }, none, new Set(shown)).options.filter((o) => o.slot);

    it("leaves out a shown round's due slots and keeps another round's of the same Med time", () => {
      const slots = [...comfort(6, "overdue"), ...comfort(10, "due")];
      expect(dueOptions(slots, [key(6)])).toMatchObject([
        { value: `${A}@10:00@2026-11-18T10:00:00.000Z`, passId: COMFORT, slotAt: "2026-11-18T10:00:00.000Z" },
        { value: `${B}@10:00@2026-11-18T10:00:00.000Z`, passId: COMFORT, slotAt: "2026-11-18T10:00:00.000Z" },
      ]);
      expect(dueOptions(slots, [key(6), key(10)])).toEqual([]);
    });

    it("leaves out a clock Med time's due slots by its one round", () => {
      const slots = [slot(A, MORNING, 8, "due", clock), slot(B, MORNING, 8, "due", clock)];
      expect(dueOptions(slots, [`pass:${MORNING}`])).toEqual([]);
      expect(dueOptions(slots, []).map((o) => [o.value, o.slotAt])).toEqual([
        [`${A}@08:00`, null],
        [`${B}@08:00`, null],
      ]);
    });
  });
});
