import { afterEach, describe, expect, test } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../../test/found";
import { renderWithDevice } from "../../../../../../test/device";
import { allergy, TEST_GROUP } from "../../../../../../test/fixtures";
import {
  field,
  FORM,
  LISINOPRIL,
  LIST,
  MEDS,
  MEDICATION_ROUTES,
  medicationUrl,
  submit,
  world,
} from "../medicationWorld";
import { PROFILE_ROUTES } from "../../profile/profileWorld";

// The recipient's allergies on the Medications side: none on the list or a
// medication's page (they're on the profile: profile/allergies.browser.test.tsx),
// the old allergies URL landing on the
// profile's Allergies band, the print block at the top of the printed list in print media,
// and the name field's warning on adding and renaming (which still saves).
// The device is offline throughout. An allergy and "No known allergies"
// reaching another device are roundtrip.mjs's sync matrix (6b).

const PENICILLIN = allergy({ substance: "Penicillin", reaction: "hives", severity: "severe" });
const ROUTES = [...MEDICATION_ROUTES, ...PROFILE_ROUTES];
const PROFILE = `/app/groups/${TEST_GROUP.id}/profile`;
const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: ROUTES, url, fixtures: world(), role: "caretaker", ...options });

const BAND = `${PROFILE}#allergies`;
/** The profile's Allergies band is where the address lands (`#allergies`). */
const bandIsTheTarget = () => document.getElementById("allergies")?.dataset.section === "allergies";

afterEach(async () => {
  await commands.media(null);
});

test.each([
  ["the list tab", LIST],
  ["a medication's page", medicationUrl(LISINOPRIL.id)],
])("%s shows no allergies, with one on file", async (_, url) => {
  await open(url, { fixtures: [world(), PENICILLIN] });
  await waitUntil(() => !!document.querySelector("main")?.textContent?.includes("Lisinopril"), "the page");
  expect(document.querySelector("main")?.textContent).not.toMatch(/allerg|penicillin/i);
});

describe("the old allergies URL", () => {
  test.each(["caretaker", "viewer"] as const)(
    "it lands a %s on the profile, at its Allergies band",
    async (role) => {
      const device = await open(`${MEDS}/list/allergies`, { role, fixtures: [world(), PENICILLIN] });
      await expect.poll(() => device.location() + device.hash()).toBe(BAND);
      await waitUntil(bandIsTheTarget, "the Allergies band");
      expect(document.querySelector("[role=dialog]")).toBeNull();
    },
  );
});

describe("the printed list", () => {
  test("at 420 in print media, the allergies are at the top, above the medications", async () => {
    await open(`${MEDS}/print`, { width: 420, frame: true, fixtures: [world(), PENICILLIN] });
    await waitUntil(
      () => !!document.querySelector<HTMLElement>("main [data-print-allergies]"),
      "the print block",
    );
    await commands.media("print");
    const block = document.querySelector<HTMLElement>("main [data-print-allergies]")!;
    const current = document.querySelector<HTMLElement>('main [data-print-section="print-current"]')!;
    expect(block.dataset.printAllergies).toBe("recorded");
    expect(
      [...document.querySelectorAll<HTMLElement>("main [data-print-allergy]")].map((li) =>
        li.textContent?.trim(),
      ),
    ).toContain("Penicillin (hives, severe)");
    expect(block.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.getClientRects().length).toBeGreaterThan(0);
    expect(block.getBoundingClientRect().right).toBeLessThanOrEqual(
      document.documentElement.clientWidth + 0.5,
    );
  });
});

describe("the name field's warning", () => {
  const warning = () => {
    const input = field("name");
    return input ? (document.getElementById(`${input.id}-warn`)?.textContent?.trim() ?? null) : null;
  };

  test("adding a medication whose name matches an allergy warns on the name; a partial-word match doesn't", async () => {
    await open(`${LIST}/new`, { fixtures: [world(), PENICILLIN] });
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.fill(await found(() => field("name")), "penicillin VK");
    await expect.poll(warning).toBe("Matches an allergy on file: Penicillin (severe)");
    await userEvent.fill(await found(() => field("name")), "Amoxicillin");
    await expect.poll(warning).toBe(null);
  });

  test("picking a suggested name that matches an allergy warns too", async () => {
    await open(`${LIST}/new`, {
      fixtures: [world(), allergy({ substance: "Ibuprofen", severity: "severe" })],
    });
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.fill(await found(() => field("name")), "ibu");
    await expect.poll(warning).toBe(null);
    await userEvent.click(page.getByRole("option", { name: "Ibuprofen (Advil, Motrin)", exact: true }));
    await expect.poll(() => field("name")?.value).toBe("Ibuprofen (Advil, Motrin)");
    await expect.poll(warning).toBe("Matches an allergy on file: Ibuprofen (severe)");
  });

  test("renaming a medication to a matching name warns (not an error) and still saves", async () => {
    const device = await open(`${LIST}/${LISINOPRIL.id}/edit`, { fixtures: [world(), PENICILLIN] });
    await waitUntil(() => !!FORM(), "the edit sheet");
    await userEvent.fill(await found(() => field("name")), "Penicillin VK");
    await expect.poll(warning).toBe("Matches an allergy on file: Penicillin (severe)");
    expect(field("name")?.getAttribute("aria-invalid")).not.toBe("true");
    await userEvent.click(submit());
    await waitUntil(() => !FORM(), "the sheet to close");
    await device.settle();
    expect(await device.query("SELECT name FROM medication WHERE id = ?", [LISINOPRIL.id])).toEqual([
      { name: "Penicillin VK" },
    ]);
  });
});
