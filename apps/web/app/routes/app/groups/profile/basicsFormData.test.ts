import { describe, expect, it } from "vitest";
import { basicsValues, changedRoutineOnly, openedField, parseBasics, routineOpened } from "./basicsFormData";

const EMPTY = {
  name: "",
  preferredName: "",
  dateOfBirth: "",
  codeStatus: "",
  bloodType: "",
  primaryLanguage: "",
  pronouns: "",
};

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe("parseBasics", () => {
  it("trims text and keeps every field", () => {
    expect(
      parseBasics(
        {
          name: " Edith Example ",
          preferredName: " Edie ",
          dateOfBirth: "1941-03-09",
          codeStatus: "dnrPolst",
          bloodType: "O-",
          primaryLanguage: " English ",
          pronouns: "she/her",
        },
        "basics",
      ),
    ).toEqual({
      ok: true,
      data: {
        name: "Edith Example",
        preferredName: "Edie",
        dateOfBirth: "1941-03-09",
        codeStatus: "dnrPolst",
        bloodType: "O-",
        primaryLanguage: "English",
        pronouns: "she/her",
      },
    });
  });

  it("clears every empty optional field, and sends no other sheet's", () => {
    expect(parseBasics({ ...EMPTY, name: "Edith Example", preferredName: "  " }, "basics")).toEqual({
      ok: true,
      data: {
        name: "Edith Example",
        preferredName: null,
        dateOfBirth: null,
        codeStatus: null,
        bloodType: null,
        primaryLanguage: null,
        pronouns: null,
      },
    });
    expect(parseBasics({ notes: " \n " }, "note")).toEqual({ ok: true, data: { notes: null } });
    expect(parseBasics({ likes: " Tea. " }, "routine")).toEqual({
      ok: true,
      data: { routineMeals: null, routineMobility: null, routineSleep: null, likes: "Tea.", dislikes: null },
    });
  });

  it("refuses an empty name", () => {
    expect(parseBasics({ ...EMPTY, name: "  " }, "basics")).toMatchObject({
      ok: false,
      issues: [{ path: "name", message: "Enter a name." }],
    });
  });

  it("refuses a birthday that isn't a date", () => {
    for (const dateOfBirth of ["not a date", "1941-02-30", "03/09/1941"]) {
      expect(parseBasics({ ...EMPTY, name: "Edie", dateOfBirth }, "basics")).toMatchObject({
        ok: false,
        issues: [{ path: "dateOfBirth", message: "Enter a valid date." }],
      });
    }
  });

  it("refuses a code status or blood type that isn't one of the options", () => {
    const result = parseBasics({ ...EMPTY, name: "Edie", codeStatus: "maybe", bloodType: "C+" }, "basics");
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.issues).toEqual([
      { path: "codeStatus", message: "Choose one of the options." },
      { path: "bloodType", message: "Choose one of the options." },
    ]);
  });

  it("says each text field's own limit", () => {
    const result = parseBasics(
      {
        ...EMPTY,
        name: "x".repeat(121),
        pronouns: "x".repeat(41),
        primaryLanguage: "x".repeat(61),
      },
      "basics",
    );
    expect(!result.ok && result.issues).toEqual([
      { path: "name", message: "Use 120 characters or fewer." },
      { path: "primaryLanguage", message: "Use 60 characters or fewer." },
      { path: "pronouns", message: "Use 40 characters or fewer." },
    ]);
    expect(parseBasics({ notes: "x".repeat(1001) }, "note")).toMatchObject({
      ok: false,
      issues: [{ path: "notes", message: "Use 1000 characters or fewer." }],
    });
  });

  it("accepts text at its limit", () => {
    expect(parseBasics({ notes: "x".repeat(1000) }, "note")).toMatchObject({ ok: true });
  });
});

describe("basicsValues", () => {
  it("reads the sheet's own fields alone, a missing one as empty", () => {
    const posted = form({ name: "Edie", codeStatus: "dnr", notes: "Not this sheet's", likes: "Nor this" });
    expect(basicsValues(posted, "basics")).toEqual({ ...EMPTY, name: "Edie", codeStatus: "dnr" });
    expect(basicsValues(posted, "note")).toEqual({ notes: "Not this sheet's" });
  });
});

describe("changedRoutineOnly", () => {
  it("leaves out a routine field that is as the form opened; an emptied one is cleared", () => {
    const posted = form({
      likes: "",
      routineMeals: "At 8.\r\nSoft.",
      dislikes: "Noise",
      [openedField("likes")]: "Tea",
      [openedField("routineMeals")]: "At 8.\nSoft.",
    });
    const parsed = parseBasics(basicsValues(posted, "routine"), "routine");
    expect(parsed.ok && changedRoutineOnly(parsed.data, routineOpened(posted))).toEqual({
      likes: null,
      dislikes: "Noise",
    });
  });
});
