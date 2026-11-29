import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import * as booklet from "./route";
import { page as providersPage } from "./pages/providers";
import { PROVIDER_TYPE_META } from "~/lib/providers/providerDirectory";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The booklet's providers list: grouped by type in the directory's order,
// by name within a group, each with its specialty, labelled phones and
// address; deleted providers left out; every role gets it.

const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=providers`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const lark = fx.provider({
  name: "Dr. Mira Lark",
  specialty: "Family medicine",
  phones: [
    { label: "Office", number: "(555) 010-2200" },
    { label: "After hours", number: "(555) 010-2299" },
  ],
  address: "12 Example Lane\nSpringfield",
});
const alvarez = fx.provider({ name: "Dr. Ana Alvarez", specialty: "Cardiology", phones: [] });
const clinic = fx.provider({
  type: "practice",
  name: "Maple Street Clinic",
  specialty: null,
  phones: [{ label: "Front desk", number: "(555) 010-3300" }],
});
const pharmacy = fx.provider({
  type: "pharmacy",
  name: "Corner Pharmacy",
  specialty: null,
  phones: [{ label: "", number: "(555) 010-4400" }],
  address: "1 Main St",
});
const helper = fx.provider({ type: "other", name: "Ride Share Co", specialty: "Transport", phones: [] });
const gone = fx.provider({ name: "Dr. Gone Away", deletedAt: hoursAgo(24) });

const PLURALS = ["clinician", "practice", "pharmacy", "other"].map(
  (t) => PROVIDER_TYPE_META[t as keyof typeof PROVIDER_TYPE_META].plural,
);

const WORLD = [lark, alvarez, clinic, pharmacy, helper, gone];

const open = ({ role = "owner", world = WORLD }: { role?: GroupRole; world?: Fixtures } = {}) =>
  renderWithDevice({
    route: ROUTE,
    url: URL,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
  });

const sheet = () => document.querySelector("main [data-booklet-page=providers]");
const groups = () =>
  [...(sheet()?.querySelectorAll<HTMLElement>("[data-providers-group]") ?? [])].map((section) => ({
    title: section.querySelector("h3")?.textContent?.trim(),
    names: [...section.querySelectorAll("[data-providers-field=name]")].map((el) => el.textContent?.trim()),
  }));
const row = (id: string) => sheet()?.querySelector(`[data-providers-row="${id}"]`);
const rowField = (id: string, f: string) =>
  row(id)?.querySelector(`[data-providers-field="${f}"]`)?.textContent?.trim();
const phones = (id: string) =>
  [...(row(id)?.querySelectorAll("[data-providers-phone]") ?? [])].map((el) => el.textContent?.trim());

describe("the booklet's providers list", () => {
  test("grouped clinicians, practices, pharmacies, other, by name; each with specialty, labelled phones and address", async () => {
    await open();
    await expect.poll(groups).toEqual([
      { title: PLURALS[0], names: ["Dr. Ana Alvarez", "Dr. Mira Lark"] },
      { title: PLURALS[1], names: ["Maple Street Clinic"] },
      { title: PLURALS[2], names: ["Corner Pharmacy"] },
      { title: PLURALS[3], names: ["Ride Share Co"] },
    ]);
    expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent).toBe(providersPage.title);
    expect(rowField(lark.id, "specialty")).toBe("· Family medicine");
    expect(phones(lark.id)).toEqual(["Office: (555) 010-2200", "After hours: (555) 010-2299"]);
    expect(rowField(lark.id, "address")).toBe("12 Example Lane, Springfield");
    expect(phones(alvarez.id)).toEqual([]);
    expect(rowField(clinic.id, "specialty")).toBeUndefined();
    expect(phones(pharmacy.id)).toEqual(["(555) 010-4400"]);
    expect(rowField(pharmacy.id, "address")).toBe("1 Main St");
    // The deleted provider is left out.
    expect(row(gone.id)).toBeNull();
    expect(sheet()?.textContent).not.toContain("Gone Away");
  });

  test("it stays live: a provider added on another device shows before printing", async () => {
    const device = await open();
    await expect.poll(() => groups()[0]?.names).toEqual(["Dr. Ana Alvarez", "Dr. Mira Lark"]);
    await device.sync([fx.provider({ name: "Dr. Ben Okafor", specialty: "Neurology" })]);
    await device.settle();
    await expect
      .poll(() => groups()[0]?.names)
      .toEqual(["Dr. Ana Alvarez", "Dr. Ben Okafor", "Dr. Mira Lark"]);
  });

  test("with no providers (or only deleted ones), the empty note alone", async () => {
    await open({ world: [gone] });
    await expect.poll(() => !!sheet()?.querySelector("[data-providers-empty]")).toBe(true);
    expect(groups()).toEqual([]);
  });

  test("a viewer gets the page", async () => {
    await open({ role: "viewer" });
    await expect.poll(() => groups().map((g) => g.title)).toEqual(PLURALS);
  });
});
