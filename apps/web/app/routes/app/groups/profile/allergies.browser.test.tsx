import type { GroupRole } from "../../../../../test/fixtures";

import { heldLook } from "@caretook/ui/test";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { reactionSuggestions, substanceSuggestions } from "~/lib/medications/allergySuggestions";
import { found, waitUntil } from "../../../../../test/found";
import { allergy, at, fx, TEST_GROUP, TEST_RECIPIENT } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { appUrls } from "~/lib/app-shell/appUrls";
import { requiredLabels, saysOptional } from "../../../../../test/required";
import { JUNE, openProfile, PROFILE_URL, sections } from "./profileWorld";

// The recipient's allergies on the profile: the band for each role and state
// (on file, most severe first and a severe one marked; No known allergies;
// not recorded), No known allergies recorded and cleared from the band, and
// each allergy's sheet over the profile, as conditions': Add (which clears No
// known allergies), a row opening its own sheet to change it (with Undo) or
// remove it at once (soft and scrubbed, whose Undo brings it back as it was
// and clears No known allergies recorded since), one deleted while open, a
// refusal on its field; both text fields suggesting only once typed (the
// group's own first) with free text still saved; and a viewer with no
// controls whose sheet URLs show the profile. The device is offline
// throughout, so every write is a local one. The Medications summary and the
// old URL are medications/allergies/allergies.browser.test.tsx's; the
// server's rules are recipientAllergy's integration tests; the suggestions'
// matching is allergySuggestions.test.ts's; an allergy reaching another
// device is roundtrip's sync matrix (6b).

const SECTION = () => document.querySelector<HTMLElement>("main [data-section=allergies]");
const section = () => {
  const el = SECTION();
  return {
    state: el?.dataset.allergies ?? null,
    rows: [...(el?.querySelectorAll("[data-allergy]") ?? [])].map((li) => li.textContent?.trim()),
    severe: [...(el?.querySelectorAll("[data-allergy][data-severe]") ?? [])].map((li) =>
      li.textContent?.trim(),
    ),
    links: [...(el?.querySelectorAll("li[data-allergy] a") ?? [])].map((a) => a.getAttribute("href")),
    add: el?.querySelector("a[data-add-allergy]")?.textContent?.trim() ?? null,
  };
};
const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const ADD = () => SHEET()?.querySelector<HTMLFormElement>('[data-allergy-form="add"]') ?? null;
const EDIT = () => SHEET()?.querySelector<HTMLFormElement>('[data-allergy-form="edit"]') ?? null;
const undoIn = (label: string) =>
  page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" });
/** Open an allergy's sheet from its row on the band. */
const openRow = async (substance: string) => {
  const row = await found(() =>
    [...(SECTION()?.querySelectorAll<HTMLAnchorElement>("li[data-allergy] a") ?? [])].find((a) =>
      a.textContent?.includes(substance),
    ),
  );
  await userEvent.click(row);
  await waitUntil(() => !!EDIT(), `${substance}'s sheet`);
};
const remove = async () => userEvent.click(page.getByRole("button", { name: "Remove allergy" }));

/** Submit a sheet's form and wait until the sheet closes. */
const submit = async (form: () => HTMLFormElement | null, press = userEvent.click) => {
  const submitted = await found(form);
  await press(await found(() => submitted.querySelector('button[type="submit"]')));
  await waitUntil(() => form() !== submitted, "the sheet to close");
};

/** Fill a sheet's form and save it (Tab after each text field closes its suggestions). */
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
        add: role === "viewer" ? null : "Add an allergy",
      });
      if (role !== "viewer")
        expect(section().links).toEqual([PENICILLIN, LATEX].map((a) => appUrls.allergy(TEST_GROUP.id, a.id)));
    },
  );

  test("an allergy's row looks pressed while held", async () => {
    await open("caretaker", { fixtures: [LATEX] });
    const row = await found(() => document.querySelector("main li[data-allergy] a"));
    row.scrollIntoView({ block: "center" });
    const { rest, held } = await heldLook(row);
    expect(held.backgroundColor).not.toBe(rest.backgroundColor);
  });

  test.each([
    ["Add", appUrls.newAllergy(TEST_GROUP.id)],
    ["the old allergies", `${PROFILE_URL}/allergies`],
    ["an allergy's", appUrls.allergy(TEST_GROUP.id, PENICILLIN.id)],
  ])("a viewer opening %s sheet lands on the profile", async (_, url) => {
    const device = await open("viewer", { url, fixtures: [PENICILLIN] });
    await expect.poll(device.location).toBe(PROFILE_URL);
    await waitUntil(() => section().state === "recorded", "the section");
    expect(SHEET()).toBeNull();
  });

  test("a viewer sees No known allergies and not recorded as text, with no controls", async () => {
    const device = await open("viewer");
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
    expect(section().add).toBe("Add an allergy");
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

describe("an allergy's sheet", () => {
  test("offline: Add (clearing No known allergies); a row opens its sheet, and a change saves with Undo; Remove at once (soft, scrubbed, no dialog); Cancel saves nothing", async () => {
    const device = await open("owner");
    await waitUntil(() => section().state === "notRecorded", "the section");
    await userEvent.click(await found(() => SECTION()?.querySelector("[data-record-no-known]")));
    await expect.poll(() => section().state).toBe("none");

    await userEvent.click(await found(() => SECTION()?.querySelector("a[data-add-allergy]")));
    await waitUntil(() => !!ADD(), "the sheet");
    expect(device.location()).toBe(appUrls.newAllergy(TEST_GROUP.id));
    await save(ADD, { substance: "Penicillin", reaction: "hives", severity: "severe" });
    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)"]);
    expect((await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at).toBeNull();

    await userEvent.click(await found(() => SECTION()?.querySelector("a[data-add-allergy]")));
    await save(ADD, { substance: "Sulfa" });
    await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)", "Sulfa"]);

    await openRow("Sulfa");
    await save(EDIT, { reaction: "rash" });
    await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)", "Sulfa (rash)"]);
    await userEvent.click(undoIn("Saved: Sulfa"));
    await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)", "Sulfa"]);

    await openRow("Sulfa");
    await userEvent.fill(await found(() => EDIT()?.querySelector("[name=reaction]")), "a typo");
    await userEvent.keyboard("{Tab}");
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => !SHEET() && device.location()).toBe(PROFILE_URL);
    expect(await device.query(ALLERGY_SQL, ["Sulfa"])).toMatchObject([{ reaction: null }]);

    const [sulfa] = await device.query<{ id: string }>(
      "SELECT id FROM recipient_allergy WHERE substance = ?",
      ["Sulfa"],
    );
    await openRow("Sulfa");
    await remove();
    await expect.poll(() => !SHEET() && device.location()).toBe(PROFILE_URL);
    await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)"]);
    expect(document.querySelector("dialog[open]")).toBeNull();
    await expect.element(undoIn("Deleted: Sulfa")).toBeVisible();
    // Scrubbed here as the server scrubs it.
    const [removed] = await device.query<{ deleted_at: string | null }>(ALLERGY_BY_ID_SQL, [sulfa?.id]);
    expect(removed).toMatchObject({ substance: "", reaction: null, severity: "unknown" });
    expect(removed?.deleted_at).toBeTruthy();
  });

  test("Undo of a remove brings the allergy back with its reaction and severity, clearing No known allergies recorded since", async () => {
    const device = await open("caretaker", { fixtures: [PENICILLIN] });
    await openRow("Penicillin");
    await remove();
    await expect.poll(() => section().state).toBe("notRecorded");
    await expect.poll(SHEET).toBeNull();

    // Nothing left, so No known allergies can be recorded before the Undo.
    await userEvent.click(await found(() => SECTION()?.querySelector("[data-record-no-known]")));
    await expect.poll(() => section().state).toBe("none");

    await userEvent.click(undoIn("Deleted: Penicillin"));
    await expect.poll(() => section().rows).toEqual(["Penicillin (hives, severe)"]);
    expect(await device.query(ALLERGY_BY_ID_SQL, [PENICILLIN.id])).toEqual([
      { substance: "Penicillin", reaction: "hives", severity: "severe", deleted_at: null },
    ]);
    expect((await device.query<{ at: string | null }>(NO_KNOWN_SQL, [TEST_RECIPIENT.id]))[0]?.at).toBeNull();
  });

  test("a save with nothing it's allergic to is refused on that field", async () => {
    const device = await open("caretaker", { fixtures: [PENICILLIN] });
    await openRow("Penicillin");
    const substance = await found(() => EDIT()?.querySelector<HTMLInputElement>("[name=substance]"));
    await userEvent.clear(substance);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => substance.getAttribute("aria-invalid")).toBe("true");
    await expect.element(substance).toHaveFocus();
    expect(await device.query(ALLERGY_BY_ID_SQL, [PENICILLIN.id])).toMatchObject([
      { substance: "Penicillin" },
    ]);
  });

  test("deleted elsewhere while its sheet is open, it says so; an old link to it lands on the profile", async () => {
    const device = await open("caretaker", { fixtures: [PENICILLIN] });
    await openRow("Penicillin");
    const deleted = allergy({ id: PENICILLIN.id, substance: "Penicillin", deletedAt: at() });
    await device.sync(deleted);
    await device.settle();
    await expect.element(getByCss("[role=dialog] [data-allergy-gone]")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Close" }).last());
    await expect.poll(() => !SHEET() && device.location()).toBe(PROFILE_URL);

    const again = await open("caretaker", {
      fixtures: [deleted],
      url: appUrls.allergy(TEST_GROUP.id, PENICILLIN.id),
    });
    await expect.poll(again.location).toBe(PROFILE_URL);
  });
});

describe("suggestions", () => {
  const input = (field: string) =>
    ADD()?.querySelector<HTMLInputElement>(`[data-allergy-field=${field}] input[role="combobox"]`);
  const listed = () =>
    [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((o) => o.textContent?.trim());
  const PECANS = allergy({ substance: "Pecans", reaction: "Swelling of the lips", severity: "moderate" });

  test("the add form marks only what they're allergic to, no label says optional; nothing suggested on focus; a letter lists the filtered names, the group's own first; a pick fills the field; free text with no suggestion still saves", async () => {
    const device = await open("caretaker", { fixtures: [PECANS], url: appUrls.newAllergy(TEST_GROUP.id) });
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

    await userEvent.click(await found(() => SECTION()?.querySelector("a[data-add-allergy]")));
    await save(ADD, { substance: "Zqx paint thinner", reaction: "Burning eyes" });
    await expect
      .poll(() => device.query(ALLERGY_SQL, ["Zqx paint thinner"]))
      .toEqual([
        { substance: "Zqx paint thinner", reaction: "Burning eyes", severity: "unknown", deleted_at: null },
      ]);
  });
});
