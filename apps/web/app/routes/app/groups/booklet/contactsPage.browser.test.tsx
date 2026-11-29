import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { commands, page } from "vitest/browser";
import * as booklet from "./route";
import { page as contactsPage } from "./pages/contacts";
import { renderWithDevice } from "../../../../../test/device";
import {
  contactShare,
  fx,
  hoursAgo,
  recipientDetails,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../test/fixtures";

// The booklet's care team contacts page, opened alone (`?pages=contacts`):
// who to call first (members and, for writers, outside contacts, in the
// emergency order with the primary marked), the care team with what they
// share, providers to call with the after-hours numbers called out, and
// pharmacies; a viewer's page leaves the outside contacts out, and a section
// with nothing in it is left out. From `sm` and in print, Call first and Care
// team are the page's two columns, each list reading down one; on a phone,
// stacked.

const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=contacts`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const SAM = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a02", name: "Sam Okafor" };
const RITA = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a03", name: "Rita Okafor" };
const MEMBERSHIP = {
  me: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6d01",
  sam: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6d02",
  rita: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6d03",
};
const NORA = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6e01";

const MEMBERS = (role: GroupRole) => [
  fx.member({
    id: MEMBERSHIP.me,
    userId: TEST_USER.id,
    role,
    relationship: "Grandson",
    emergencyRank: 2,
    isPrimaryContact: 0,
  }),
  contactShare({
    memberId: MEMBERSHIP.me,
    userId: TEST_USER.id,
    phones: [{ label: "Mobile", number: "(555) 010-7001" }],
  }),
  fx.user({ id: SAM.id, name: SAM.name }),
  fx.member({
    id: MEMBERSHIP.sam,
    userId: SAM.id,
    role: "caretaker",
    relationship: "Aide from Brightside Care",
    emergencyRank: 1,
    isPrimaryContact: 1,
  }),
  contactShare({
    memberId: MEMBERSHIP.sam,
    userId: SAM.id,
    phones: [{ label: "", number: "(555) 010-7002" }],
  }),
  fx.user({ id: RITA.id, name: RITA.name }),
  fx.member({ id: MEMBERSHIP.rita, userId: RITA.id, role: "viewer" }),
];

// The writers' details row: an outside contact third on the list.
const DETAILS = recipientDetails({
  phones: [{ label: "Home", number: "(555) 010-7100" }],
  outsideContacts: [
    { id: NORA, name: "Nora Example", phone: "(555) 010-7044", relationship: "Neighbour", emergencyRank: 3 },
  ],
});

const DOCTOR = fx.provider({
  name: "Dr. Mira Lark",
  specialty: "Family medicine",
  phones: [
    { label: "Office", number: "(555) 010-0100" },
    { label: "After hours", number: "(555) 010-0199" },
  ],
});
const PRACTICE = fx.provider({
  type: "practice",
  name: "Hillside Clinic",
  specialty: null,
  phones: [{ label: "Front desk", number: "(555) 010-0300" }],
});
const PHARMACY = fx.provider({
  type: "pharmacy",
  name: "Birch Street Pharmacy",
  specialty: null,
  phones: [{ label: "Pharmacy", number: "(555) 010-0400" }],
});
const PROVIDERS = [
  DOCTOR,
  PRACTICE,
  PHARMACY,
  fx.provider({ name: "Dr. Old Example", status: "past" }),
  fx.provider({ name: "Dr. Gone Example", deletedAt: hoursAgo(24) }),
];

const open = ({
  role = "owner",
  members,
  world = [DETAILS, PROVIDERS],
}: { role?: GroupRole; members?: Fixtures; world?: Fixtures } = {}) =>
  renderWithDevice({
    route: ROUTE,
    url: URL,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), members ?? MEMBERS(role), world],
  });

const contacts = () => document.querySelector("main [data-booklet-page=contacts]");
const sections = () =>
  [...(contacts()?.querySelectorAll<HTMLElement>("[data-contacts-section]") ?? [])].map(
    (s) => s.dataset.contactsSection,
  );
const sectionEl = (id: string) => contacts()?.querySelector(`[data-contacts-section=${id}]`);
/** Each row of a section as "Name · relationship-or-specialty | phones" with "*" for the primary. */
const rows = (id: string, rowSel = "li") =>
  [
    ...(sectionEl(id)?.querySelectorAll<HTMLElement>(
      `:scope > ul > ${rowSel}, :scope > ol > ${rowSel}, :scope > div > ul > ${rowSel}`,
    ) ?? []),
  ].map(
    (li) =>
      [
        li.querySelector("[data-contacts-name]")?.textContent?.trim(),
        [...li.querySelectorAll("[data-contacts-phone]")].map((p) => p.textContent?.trim()).join(", "),
      ].join(" | ") + (li.hasAttribute("data-primary") ? " *" : ""),
  );
const text = (id: string) => sectionEl(id)?.textContent ?? "";
const box = (el: Element | null | undefined) => {
  if (!el) throw new Error("no element");
  return el.getBoundingClientRect();
};
/** The left edges of a section's cards, rounded, with no repeats. */
const cardLefts = (id: string) => [
  ...new Set([...(sectionEl(id)?.querySelectorAll("li") ?? [])].map((li) => Math.round(box(li).left))),
];

describe("the care team contacts page", () => {
  test("an owner's page: call first in order with the primary and an outside contact, the care team, providers with after hours, pharmacies", async () => {
    await open();
    await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
    expect(contacts()?.querySelector("[data-booklet-field=title]")?.textContent).toBe(contactsPage.title);

    expect(rows("callFirst")).toEqual([
      "Sam Okafor | (555) 010-7002 *",
      `${TEST_USER.name} | (555) 010-7001 (Mobile)`,
      "Nora Example | (555) 010-7044",
    ]);
    expect(
      sectionEl("callFirst")?.querySelector("[data-primary] [data-contacts-badge=primary]"),
    ).not.toBeNull();
    expect(text("callFirst")).toContain("Neighbour");

    // By name: Alex, Rita (who shares nothing), Sam.
    expect(rows("careTeam")).toEqual([
      `${TEST_USER.name} | (555) 010-7001 (Mobile)`,
      "Rita Okafor | ",
      "Sam Okafor | (555) 010-7002",
    ]);
    expect(text("careTeam")).toContain("Grandson");
    expect(text("careTeam")).toContain("Aide from Brightside Care");

    // Current, not removed clinicians and practices; the after-hours line again under its heading.
    expect(rows("providers")).toEqual([
      "Dr. Mira Lark | (555) 010-0100 (Office), (555) 010-0199 (After hours)",
      "Hillside Clinic | (555) 010-0300 (Front desk)",
    ]);
    expect(text("providers")).toContain("Family medicine");
    const afterHours = sectionEl("providers")?.querySelector("[data-contacts-after-hours]");
    expect(afterHours?.querySelector("h4")).not.toBeNull();
    expect(
      [...(afterHours?.querySelectorAll("li") ?? [])].map((li) =>
        li.textContent?.replace(/\s+/g, " ").trim(),
      ),
    ).toEqual(["Dr. Mira Lark (555) 010-0199 (After hours)"]);

    expect(rows("pharmacies")).toEqual(["Birch Street Pharmacy | (555) 010-0400 (Pharmacy)"]);

    // The recipient's own details never print here.
    expect(contacts()?.textContent).not.toContain("(555) 010-7100");
  });

  test("a viewer's page has no outside contacts or recipient details, and still lists members and providers", async () => {
    // The details row is on this device only to show the page doesn't use it for a viewer.
    await open({ role: "viewer" });
    await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
    expect(rows("callFirst")).toEqual([
      "Sam Okafor | (555) 010-7002 *",
      `${TEST_USER.name} | (555) 010-7001 (Mobile)`,
    ]);
    expect(contacts()?.textContent).not.toContain("Nora Example");
    expect(contacts()?.textContent).not.toContain("(555) 010-7100");
    expect(rows("careTeam")).toHaveLength(3);
    expect(rows("providers")).toHaveLength(2);
  });

  test("empty sections are left out", async () => {
    await open({
      world: [fx.provider({ type: "pharmacy", name: "Birch Street Pharmacy", specialty: null })],
    });
    await expect.poll(sections).toEqual(["callFirst", "careTeam", "pharmacies"]);
  });

  describe("call first and the care team", () => {
    afterEach(async () => {
      await commands.media(null);
      await page.viewport(420, 900);
    });

    const sideBySide = () => {
      const callFirst = box(sectionEl("callFirst"));
      const careTeam = box(sectionEl("careTeam"));
      expect(callFirst.left).toBeLessThan(careTeam.left);
      expect(callFirst.right).toBeLessThanOrEqual(careTeam.left);
      expect(Math.round(callFirst.top)).toBe(Math.round(careTeam.top));
      expect(cardLefts("callFirst")).toHaveLength(1);
      expect(cardLefts("careTeam")).toHaveLength(1);
    };

    test("from sm they are the two columns, Call first on the left, each list one column", async () => {
      await page.viewport(1024, 900);
      await open();
      await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
      sideBySide();
    });

    test("on a phone the care team sits below call first", async () => {
      await open();
      await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
      expect(box(sectionEl("careTeam")).top).toBeGreaterThanOrEqual(box(sectionEl("callFirst")).bottom);
      expect(Math.round(box(sectionEl("careTeam")).left)).toBe(Math.round(box(sectionEl("callFirst")).left));
    });

    test("in print they are the two columns, even at a phone's width", async () => {
      await open();
      await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
      await commands.media("print");
      sideBySide();
    });

    test("with nothing to call first, the care team takes the page's width", async () => {
      await page.viewport(1024, 900);
      await open({
        members: [fx.member({ id: MEMBERSHIP.me, userId: TEST_USER.id, role: "owner", emergencyRank: null })],
        world: [],
      });
      await expect.poll(sections).toEqual(["careTeam"]);
      expect(contacts()?.querySelector("[data-contacts-columns]")).toBeNull();
      expect(box(sectionEl("careTeam")).width).toBeGreaterThan(box(contacts()).width * 0.75);
    });
  });
});
