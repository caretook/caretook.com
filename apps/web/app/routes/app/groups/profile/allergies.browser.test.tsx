import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { reactionSuggestions, substanceSuggestions } from "~/lib/medications/allergySuggestions";
import { found, waitUntil } from "../../../../../test/found";
import { allergy, at, fx, TEST_RECIPIENT } from "../../../../../test/fixtures";
import { requiredLabels, saysOptional } from "../../../../../test/required";
import { JUNE, openProfile, PROFILE_URL, sections } from "./profileWorld";

// The recipient's allergies on the profile (they were a
// medications sheet): the section for each role and state (on file, most
// severe first and a severe one marked; No known allergies; not recorded),
// No known allergies recorded and cleared from the section, the sheet over
// the profile (add, which clears No known allergies; edit; remove at once,
// soft and scrubbed, whose toast's Undo brings the allergy back as it was and
// clears No known allergies recorded since; Done back to the profile), both
// text fields suggesting only
// once typed (the group's own first) with free text still saved, and a viewer with no controls
// whose sheet URL shows the profile. The device is offline throughout, so
// every write is a local one. The Medications summary and the old URL are
// medications/allergies/allergies.browser.test.tsx's; the server's rules are
// recipientAllergy's integration tests; the suggestions' matching is
// allergySuggestions.test.ts's; an allergy reaching another device is
// roundtrip's sync matrix (6b).

const SECTION = () => document.querySelector<HTMLElement>("main [data-section=allergies]");
const section = () => {
  const el = SECTION();
  return {
    state: el?.dataset.allergies ?? null,
    rows: [...(el?.querySelectorAll("[data-allergy]") ?? [])].map((li) => li.textContent?.trim()),
    severe: [...(el?.querySelectorAll("[data-allergy][data-severe]") ?? [])].map((li) =>
      li.textContent?.trim(),
    ),
    edit: el?.querySelector("a[data-edit-allergies]")?.textContent?.trim() ?? null,
  };
};
const SHEET = () => document.querySelector<HTMLElement>("[role=dialog] [data-allergies-sheet]");
const ADD = () => SHEET()?.querySelector<HTMLFormElement>('[data-allergy-form="add"]') ?? null;
const EDIT = () => SHEET()?.querySelector<HTMLFormElement>('[data-allergy-form="edit"]') ?? null;
const sheetRows = () =>
  [...(SHEET()?.querySelectorAll("[data-allergy-row]") ?? [])].map((li) => li.textContent?.trim());
const sheetButton = (label: string) =>
  SHEET()!.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const undoIn = (substance: string) =>
  page.getByRole("alertdialog", { name: `Deleted: ${substance}` }).getByRole("button", { name: "Undo" });

/**
 * Submit one of the sheet's forms and wait until it's gone: a saved add form remounts empty only after
 * its write is visible, so a fill before then lands in the old form and is wiped. An edit form closes.
 */
const submit = async (form: () => HTMLFormElement | null, press = userEvent.click) => {
  const submitted = await found(form);
  await press(await found(() => submitted.querySelector('button[type="submit"]')));
  await waitUntil(() => form() !== submitted, "the saved form to clear");
};

/** Fill one of the sheet's forms and save it (Tab after each text field closes its suggestions). */
const save = async (
  form: () => HTMLFormElement | null,
  { substance, reaction, severity }: { substance?: string; reaction?: string; severity?: string },
) => {
  await waitUntil(() => !!form(), "the allergy form");
  for (const [name, text] of [
    ["substance", substance],
    ["reaction", reaction],
  ] as const) {
    if (text === undefined) continue;
    await userEvent.fill(await found(() => form()?.querySelector(`[name=${name}]`)), text);
    await userEvent.keyboard("{Tab}");
  }
  if (severity)
    await userEvent.click(
      await found(() => form()?.querySelector(`input[name="severity"][value="${severity}"]`)),
    );
  await submit(form);
};
const ALLERGY_SQL =
  "SELECT substance, reaction, severity, deleted_at FROM recipient_allergy WHERE substance = ? ORDER BY created_at DESC";
const ALLERGY_BY_ID_SQL =
  "SELECT substance, reaction, severity, deleted_at FROM recipient_allergy WHERE id = ?";
const NO_KNOWN_SQL = "SELECT no_known_allergies_at AS at FROM care_recipient WHERE id = ?";

const PENICILLIN = allergy({ substance: "Penicillin", reaction: "hives", severity: "severe" });
const LATEX = allergy({ substance: "Latex", severity: "mild" });
const GONE = allergy({ substance: "Shellfish", deletedAt: at() });

const open = (role: GroupRole, options: Parameters<typeof openProfile>[0] = {}) =>
  openProfile({ role, connected: false, ...options });

describe("the section", () => {
  test.each(["owner", "caretaker", "viewer"] as const)(
    "as %s: after Basics, before Conditions; most severe first, a severe one marked; a deleted one is gone",
    async (role) => {
      await open(role, { fixtures: [LATEX, PENICILLIN, GONE] });
      await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)", "Latex (mild)"]);
      expect(sections().slice(0, 4)).toEqual(["basics", "location", "allergies", "conditions"]);
      expect(section()).toMatchObject({
        state: "recorded",
        severe: ["Penicillin (hives, severe)"],
        edit: role === "viewer" ? null : "Edit allergies",
      });
    },
  );

  test("a viewer sees No known allergies and not recorded as text, with no controls; the sheet's URL shows the profile", async () => {
    const device = await open("viewer", { url: `${PROFILE_URL}/allergies` });
    await expect.poll(device.location).toBe(PROFILE_URL);
    await waitUntil(() => section().state === "notRecorded", "the section");
    expect(SECTION()?.querySelectorAll("a, button")).toHaveLength(0);
    expect(SHEET()).toBeNull();

    await device.sync(fx.recipient({ ...JUNE, noKnownAllergiesAt: at() }));
    await device.settle();
    await expect.poll(() => section().state).toBe("none");
    expect(SECTION()?.querySelectorAll("a, button")).toHaveLength(0);
  });

  test("not recorded: a writer records No known allergies offline, and clears it", async () => {
    const device = await open("caretaker");
    await waitUntil(() => section().state === "notRecorded", "the section");
    expect(section().edit).toBe("Add allergies");
    await userEvent.click(await found(() => SECTION()?.querySelector("[data-record-no-known]")));
    await expect.poll(() => section().state).toBe("none");
    expect(
      (await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at,
    ).toBeTruthy();
    expect(device.location()).toBe(PROFILE_URL);

    await userEvent.click(await found(() => SECTION()?.querySelector("[data-clear-no-known]")));
    await expect.poll(() => section().state).toBe("notRecorded");
    expect((await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at).toBeNull();
  });
});

describe("the sheet", () => {
  test("offline: add (clearing No known allergies), edit and remove at once (soft, no dialog); Done closes back to the profile", async () => {
    const device = await open("owner");
    await waitUntil(() => section().state === "notRecorded", "the section");
    await userEvent.click(await found(() => SECTION()?.querySelector("[data-record-no-known]")));
    await expect.poll(() => section().state).toBe("none");

    await userEvent.click(await found(() => SECTION()?.querySelector("a[data-edit-allergies]")));
    await waitUntil(() => !!ADD(), "the sheet");
    expect(device.location()).toBe(`${PROFILE_URL}/allergies`);

    await save(ADD, { substance: "Penicillin", reaction: "hives", severity: "severe" });
    await expect.poll(sheetRows).toEqual(["Penicillin (hives, severe)"]);
    expect(await device.query(ALLERGY_SQL, ["Penicillin"])).toEqual([
      { substance: "Penicillin", reaction: "hives", severity: "severe", deleted_at: null },
    ]);
    expect((await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at).toBeNull();

    await save(ADD, { substance: "Sulfa" });
    await waitUntil(() => !!SHEET()?.querySelector('button[aria-label="Edit Sulfa"]'), "Sulfa's row");
    await userEvent.click(sheetButton("Edit Sulfa"));
    await save(EDIT, { reaction: "rash" });
    await waitUntil(() => !EDIT(), "the edit form to close");
    await expect.poll(sheetRows).toEqual(["Penicillin (hives, severe)", "Sulfa (rash)"]);
    expect(await device.query(ALLERGY_SQL, ["Sulfa"])).toMatchObject([
      { reaction: "rash", severity: "unknown" },
    ]);

    const [sulfa] = await device.query<{ id: string }>(
      "SELECT id FROM recipient_allergy WHERE substance = ?",
      ["Sulfa"],
    );
    await userEvent.click(sheetButton("Remove Sulfa"));
    await expect.poll(() => sheetRows().some((t) => t?.includes("Sulfa"))).toBe(false);
    expect(document.querySelector("dialog[open]")).toBeNull();
    await expect.element(undoIn("Sulfa")).toBeVisible();
    // Scrubbed here as the server scrubs it.
    const [removed] = await device.query<{ deleted_at: string | null }>(ALLERGY_BY_ID_SQL, [sulfa?.id]);
    expect(removed).toMatchObject({ substance: "", reaction: null, severity: "unknown" });
    expect(removed?.deleted_at).toBeTruthy();

    await userEvent.click(await found(() => SHEET()?.querySelector("[data-allergies-done]")));
    await expect.poll(() => !SHEET() && device.location()).toBe(PROFILE_URL);
    await expect.poll(section).toMatchObject({
      state: "recorded",
      rows: ["Penicillin (hives, severe)"],
      severe: ["Penicillin (hives, severe)"],
      edit: "Edit allergies",
    });
  });

  test("Undo of a remove brings the allergy back with its reaction and severity, clearing No known allergies recorded since", async () => {
    const device = await open("caretaker", { fixtures: [PENICILLIN], url: `${PROFILE_URL}/allergies` });
    await waitUntil(() => !!SHEET()?.querySelector('button[aria-label="Remove Penicillin"]'), "the row");
    await userEvent.click(sheetButton("Remove Penicillin"));
    await expect.poll(sheetRows).toEqual([]);
    expect(document.querySelector("dialog[open]")).toBeNull();

    // Nothing left, so No known allergies can be recorded before the Undo.
    await userEvent.click(await found(() => SHEET()?.querySelector("[data-record-no-known]")));
    await waitUntil(() => !!SHEET()?.querySelector("[data-no-known-allergies]"), "No known allergies");
    expect(
      (await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at,
    ).toBeTruthy();

    await userEvent.click(undoIn("Penicillin"));
    await expect.poll(sheetRows).toEqual(["Penicillin (hives, severe)"]);
    expect(await device.query(ALLERGY_BY_ID_SQL, [PENICILLIN.id])).toEqual([
      { substance: "Penicillin", reaction: "hives", severity: "severe", deleted_at: null },
    ]);
    expect((await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at).toBeNull();
    expect(SHEET()?.querySelector("[data-no-known-allergies]")).toBeNull();
  });
});

describe("suggestions", () => {
  const input = (field: string) =>
    ADD()?.querySelector<HTMLInputElement>(`[data-allergy-field=${field}] input[role="combobox"]`);
  const listed = () =>
    [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((o) => o.textContent?.trim());
  const PECANS = allergy({ substance: "Pecans", reaction: "Swelling of the lips", severity: "moderate" });

  test("the add form marks only what they're allergic to, no label says optional; nothing suggested on focus; a letter lists the filtered names, the group's own first; a pick fills the field; free text with no suggestion still saves", async () => {
    const device = await open("caretaker", { fixtures: [PECANS], url: `${PROFILE_URL}/allergies` });
    const group = [{ substance: "Pecans", reaction: "Swelling of the lips" }];

    await waitUntil(() => !!ADD(), "the sheet");
    expect(requiredLabels(ADD())).toEqual(["Allergic to"]);
    expect(saysOptional(ADD())).toBe(false);
    await expect
      .poll(() => ADD()?.querySelector('[name="substance"]')?.getAttribute("aria-required"))
      .toBe("true");
    await expect
      .poll(() => ADD()?.querySelector('[name="reaction"]')?.hasAttribute("aria-required"))
      .toBe(false);

    await userEvent.click(await found(() => input("substance")));
    await expect.poll(() => input("substance")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    await userEvent.keyboard("p");
    const substances = substanceSuggestions("p", group);
    expect(substances[0]).toBe("Pecans");
    expect(substances).not.toEqual(substanceSuggestions("", group));
    await expect.poll(listed).toEqual(substances);
    await userEvent.keyboard("en");
    await userEvent.click(page.getByRole("option", { name: "Penicillin" }));
    await expect.poll(() => input("substance")?.value).toBe("Penicillin");
    await expect.poll(() => document.querySelector('[role="listbox"]')).toBeNull();

    await userEvent.click(await found(() => input("reaction")));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    await userEvent.keyboard("s");
    const reactions = reactionSuggestions("s", group);
    expect(reactions[0]).toBe("Swelling of the lips");
    await expect.poll(listed).toEqual(reactions);
    await userEvent.keyboard("{Backspace}");
    await expect.poll(() => document.querySelector('[role="listbox"]')).toBeNull();
    await userEvent.keyboard("hiv");
    await userEvent.click(page.getByRole("option", { name: "Hives" }));
    await expect.poll(() => input("reaction")?.value).toBe("Hives");

    // A double click still adds one.
    await submit(ADD, userEvent.dblClick);
    await expect
      .poll(() => device.query(ALLERGY_SQL, ["Penicillin"]))
      .toEqual([{ substance: "Penicillin", reaction: "Hives", severity: "unknown", deleted_at: null }]);

    await save(ADD, { substance: "Zqx paint thinner", reaction: "Burning eyes" });
    await expect
      .poll(() => device.query(ALLERGY_SQL, ["Zqx paint thinner"]))
      .toEqual([
        { substance: "Zqx paint thinner", reaction: "Burning eyes", severity: "unknown", deleted_at: null },
      ]);
  });
});
