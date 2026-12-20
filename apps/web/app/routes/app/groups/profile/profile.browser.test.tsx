import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as booklet from "../booklet/route";
import { common, profile as profileText } from "@caretook/data/i18n";
import { recipientDetails, fx, TEST_GROUP } from "../../../../../test/fixtures";
import { blankPart, dayError, dayPart, postedDay } from "../../../../../test/dayField";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { PHONE_LABELS } from "~/lib/providers/contactActions";
import { textOf } from "~/lib/i18n/text";
import {
  basicsLines,
  DETAILS,
  errorOf,
  JUNE,
  juneAge,
  openProfile,
  PRINT_URL,
  PROFILE_URL,
  SAM,
  sections,
  sheetUrl,
  TIMELINE_URL,
} from "./profileWorld";

// The recipient's profile (profiles.mjs's screen steps): the ways in, the
// page for each role, Print's menu into the care booklet, offline, and the Basics,
// Contact and Insurance sheets.
// The server is profileWorld's stand-in (saves sync back); what the server
// decides is in packages/{data,api}/src/profiles.int.test.ts, the form rules
// in basicsFormData.test.ts and detailsFormData.test.ts, and a demotion
// losing the details row for real is app-shell.mjs's step 4.

const WRITER_SECTIONS = [
  "basics",
  "location",
  "allergies",
  "conditions",
  "documents",
  "note",
  "routine",
  "contact",
  "insurance",
  "emergency",
];
/** Where the profile's Print menu goes: the care booklet (the emergency sheet's own page is PRINT_URL). */
const BOOKLET_URL = `/app/groups/${TEST_GROUP.id}/booklet`;
const BOOKLET_ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const h1 = () => document.querySelector("main [data-profile-header] h1")?.textContent?.trim();
/** The header's Print: a menu of the booklet's profile sheets. */
const printMenu = () =>
  document.querySelector<HTMLButtonElement>("main [data-profile-header] button[data-page-print]");
const editLink = (sel: string) => document.querySelector<HTMLAnchorElement>(`main a${sel}`);
const editDisabled = (sel: string) => document.querySelector<HTMLButtonElement>(`main button${sel}:disabled`);
const sheet = () => document.querySelector("[role=dialog]");
const field = (name: string) => getByCss(`[role=dialog] [name="${name}"]`);
const submit = () => getByCss('[role=dialog] button[type="submit"]');
const detailsRows = (device: { query: <T>(sql: string) => Promise<T[]> }) =>
  device.query<{ n: number }>("SELECT count(*) AS n FROM care_recipient_details").then((r) => r[0]!.n);

/** The writers' cards as the page shows them. */
const contactLinks = () =>
  [...document.querySelectorAll<HTMLAnchorElement>("main [data-recipient-contact] a[data-action]")].map(
    (a) => `${a.dataset.action}=${a.getAttribute("href")}`,
  );
const plans = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-section=insurance] li[data-plan]")].map((li) => ({
    rank: li.dataset.plan,
    title: li.querySelector("[data-plan-title]")?.textContent?.trim(),
    memberId: li.querySelector("[data-member-id]")?.textContent?.trim(),
    group: li.querySelector("[data-group-number]")?.textContent?.trim() ?? null,
    call: li.querySelector('a[data-action="call"]')?.getAttribute("href") ?? null,
    callName: li.querySelector('a[data-action="call"] .sr-only')?.textContent?.trim() ?? null,
  }));

describe("the ways in", () => {
  test.each([420])(
    "at %i, the group menu's profile item opens the profile; the timeline has no profile link (timeline-ux-2)",
    async (width) => {
      const device = await openProfile({ url: TIMELINE_URL, frame: true, width });
      await expect.element(page.getByRole("heading", { level: 1, name: "Timeline" })).toBeVisible();
      expect(page.getByRole("main").getByRole("link", { name: "Grandma June's profile" }).query()).toBeNull();
      await userEvent.click(page.getByRole("button", { name: /switch care group$/ }));
      await userEvent.click(page.getByRole("menuitem", { name: "Grandma June's profile" }));
      await expect.poll(device.location).toBe(PROFILE_URL);
      await expect.poll(h1).toBe("Grandma June");
    },
  );
});

describe("the page by role", () => {
  test("an owner: the name, full name, birthday and age, Basics, the note, the writers' cards, Print and Edit; Contact calls, texts, emails and maps, and Insurance shows each plan by rank with a call", async () => {
    await openProfile();
    await expect.poll(h1).toBe("Grandma June");
    await expect.element(getByCss("main [data-full-name]")).toHaveTextContent(JUNE.name);
    await expect
      .element(getByCss("main [data-birthday]"))
      .toHaveTextContent(`Born June 2, 1940 · ${juneAge()}`);
    expect(basicsLines()).toMatchObject({
      codeStatus: "DNR",
      primaryLanguage: "English",
      pronouns: "she/her",
    });
    expect(basicsLines().bloodType).toMatch(/^A\+/);
    await expect.element(getByCss("main [data-note]")).toHaveTextContent(JUNE.notes);
    expect(sections()).toEqual(WRITER_SECTIONS);
    expect(editLink("[data-edit-basics]")?.getAttribute("href")).toBe(sheetUrl("basics"));
    expect(printMenu()?.getAttribute("aria-label")).toBe("Print");
    for (const id of ["note", "routine", "contact", "insurance", "emergency"] as const)
      expect(editLink(`[data-edit-sheet="${id}"]`)?.getAttribute("href")).toBe(sheetUrl(id));
    await expect.element(getByCss("main [data-viewer-more]")).not.toBeInTheDocument();
    // Contact calls, texts and emails; Insurance shows each plan by rank with a call.
    await expect
      .poll(contactLinks)
      .toEqual(["call=tel:5550107100", "text=sms:5550107100", "email=mailto:june.moreno@example.com"]);
    const [first, second] = plans();
    expect(plans()).toHaveLength(2);
    expect(first).toMatchObject({
      rank: "primary",
      memberId: "1EG4-TE5-MK99",
      group: null,
      call: "tel:5550107300",
    });
    expect(first?.title).toMatch(/Medicare · Part A and B$/);
    expect(first?.callName).toMatch(/^Call Medicare/);
    expect(second).toMatchObject({
      rank: "secondary",
      memberId: "EMH-100200-01",
      group: "GRP-77001",
      call: "tel:5550107310",
    });
  });

  test("a caretaker: the same page, with Edit, Print and the writers' cards", async () => {
    await openProfile({ role: "caretaker" });
    await expect.poll(h1).toBe("Grandma June");
    expect(sections()).toEqual(WRITER_SECTIONS);
    expect(editLink("[data-edit-basics]")).not.toBeNull();
    expect(printMenu()).not.toBeNull();
    await expect.element(getByCss("main [data-viewer-more]")).not.toBeInTheDocument();
  });

  test("a viewer: the basics and note, Print but no Edit, no writers' cards, the caretakers line, and no details row", async () => {
    const device = await openProfile({ role: "viewer" });
    await expect.poll(h1).toBe("Grandma June");
    expect(sections()).toEqual(["basics", "location", "allergies", "conditions", "note"]);
    expect(basicsLines().codeStatus).toBe("DNR");
    await expect.element(getByCss("main [data-note]")).toHaveTextContent(JUNE.notes);
    expect(document.querySelector("main [data-edit-basics], main [data-edit-sheet]")).toBeNull();
    expect(printMenu()).not.toBeNull();
    await expect.element(getByCss("main [data-viewer-more]")).toBeInTheDocument();
    expect(await detailsRows(device)).toBe(0);
  });

  const guarded: [GroupRole, string][] = [
    ["viewer", sheetUrl("basics")],
    ["viewer", sheetUrl("note")],
    ["viewer", sheetUrl("routine")],
    ["viewer", sheetUrl("contact")],
    ["viewer", sheetUrl("insurance")],
    ["viewer", sheetUrl("emergency")],
    ["viewer", PRINT_URL],
    ["caretaker", sheetUrl("emergency")],
  ];
  test.each(guarded)("a %s opening %s lands on the profile", async (role, url) => {
    const device = await openProfile({ role, url });
    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.poll(h1).toBe("Grandma June");
    expect(sheet()).toBeNull();
    await expect.element(getByCss("main [data-emergency-sheet]")).not.toBeInTheDocument();
  });

  test("a change from another device shows without a reload", async () => {
    const device = await openProfile({ role: "viewer" });
    await expect.poll(h1).toBe("Grandma June");
    await device.sync(fx.recipient({ ...JUNE, preferredName: "Nana June", notes: "Now uses a walker." }));
    await device.settle();
    expect(h1()).toBe("Nana June");
    await expect.element(getByCss("main [data-note]")).toHaveTextContent("Now uses a walker.");
  });

  test("a writer demoted to viewer loses the writers' cards without a reload, and gets them back", async () => {
    const device = await openProfile({ role: "caretaker" });
    await expect.poll(sections).toEqual(WRITER_SECTIONS);
    const me = await device.query<{ id: string }>("SELECT id FROM care_group_member WHERE user_id = ?", [
      device.user.id,
    ]);
    const membership = (role: GroupRole) =>
      fx.member({
        id: me[0]!.id,
        userId: device.user.id,
        role,
        relationship: "Grandson",
        emergencyRank: 1,
        isPrimaryContact: 1,
      });
    // The role arrives, then the stream takes the details row away.
    await device.sync(membership("viewer"));
    await device.unsync([recipientDetails()]);
    await device.settle();
    expect(sections()).toEqual(["basics", "location", "allergies", "conditions", "note"]);
    await expect.element(getByCss("main [data-viewer-more]")).toBeInTheDocument();
    await expect.element(getByCss("main [data-edit-basics]")).not.toBeInTheDocument();

    await device.sync([membership("caretaker"), recipientDetails(DETAILS)]);
    await device.settle();
    expect(sections()).toEqual(WRITER_SECTIONS);
    expect(plans()).toHaveLength(2);
  });
});

describe("Print is a menu of the booklet's profile sheets, each opening the booklet with it alone ticked", () => {
  const picks = () =>
    [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")].map(
      (box) => box.dataset.bookletPick,
    );
  const ticked = () =>
    [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")]
      .filter((box) => box.checked)
      .map((box) => box.dataset.bookletPick);
  const menuItems = () =>
    [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].map((m) => m.textContent?.trim());
  const follow = async (role: GroupRole, item: string, id: string) => {
    const device = await openProfile({ role, routes: [BOOKLET_ROUTE] });
    await userEvent.click(page.getByRole("button", { name: "Print", exact: true }));
    await expect.poll(menuItems).toContain(item);
    const items = menuItems();
    await userEvent.click(page.getByRole("menuitem", { name: item }));
    await expect.poll(device.location).toBe(`${BOOKLET_URL}?pages=${id}`);
    await expect.poll(picks).toContain("front");
    expect(ticked()).toEqual([id]);
    return items;
  };

  test("a caretaker's menu has the four sheets; the emergency sheet opens alone, with the emergency contacts", async () => {
    expect(await follow("caretaker", "Emergency sheet", "emergency")).toEqual([
      "Profile",
      "Daily routine",
      "Emergency sheet",
      "Care team contacts",
    ]);
    const contacts = () =>
      [
        ...document.querySelectorAll(
          "main [data-booklet-page=emergency] [data-emergency-sheet] [data-sheet-contact] [data-sheet-name]",
        ),
      ].map((el) => el.textContent?.trim());
    await expect.poll(contacts).toContain(SAM.name);
  });

  test("a viewer's menu and booklet have neither the emergency sheet nor its content", async () => {
    expect(await follow("viewer", "Profile", "front")).not.toContain("Emergency sheet");
    expect(picks()).not.toContain("emergency");
    expect(document.querySelector("main [data-booklet-page=emergency]")).toBeNull();
    expect(document.querySelector("main [data-emergency-sheet]")).toBeNull();
    // Its content: the heading and an outside emergency contact (a viewer's device has no details row).
    const text = document.querySelector("main")?.textContent ?? "";
    expect(text).not.toContain("Emergency information");
    expect(text).not.toContain(DETAILS.outsideContacts[0]!.name as string);
  });
});

describe("offline", () => {
  test("the page reads from the device; every Edit is disabled and says it needs a connection; Print stays; online again they're links", async () => {
    const device = await openProfile({ connected: false });
    await expect.poll(h1).toBe("Grandma June");
    expect(sections()).toEqual(WRITER_SECTIONS);
    expect(plans()).toHaveLength(2);
    expect(contactLinks().length).toBeGreaterThan(0);
    for (const sel of [
      "[data-edit-basics]",
      ...["note", "routine", "contact", "insurance", "emergency"].map((s) => `[data-edit-sheet="${s}"]`),
    ]) {
      const button = await found(() => editDisabled(sel), { message: sel });
      expect(editLink(sel), sel).toBeNull();
      expect(
        document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent?.trim(),
      ).toBe(profileText.text.needsConnection);
    }
    await expect
      .element(getByCss("main [data-profile-header] [data-needs-connection]"))
      .toHaveTextContent(profileText.text.needsConnection);
    expect(printMenu()).not.toBeNull();

    device.connect(true);
    await expect.poll(() => !!editLink("[data-edit-basics]")).toBe(true);
    for (const s of ["note", "routine", "contact", "insurance", "emergency"])
      expect(editLink(`[data-edit-sheet="${s}"]`), s).not.toBeNull();
    await expect.element(getByCss("main [data-needs-connection]")).not.toBeInTheDocument();
  });

  test.each<GroupRole>(["viewer"])("a %s offline still has Print, the booklet's menu", async (role) => {
    await openProfile({ role, connected: false });
    await expect.poll(h1).toBe("Grandma June");
    expect(printMenu()).not.toBeNull();
  });

  test("a sheet opened offline says it needs a connection, and Save is disabled", async () => {
    await openProfile({ connected: false, url: sheetUrl("basics") });
    await expect.element(field("name")).toBeInTheDocument();
    await expect
      .element(getByCss("[role=dialog] [data-needs-connection]"))
      .toHaveTextContent(profileText.text.needsConnection);
    await expect.element(submit()).toBeDisabled();
  });
});

describe("the Basics sheet", () => {
  test("opens from Edit, starting from the saved profile, every field labelled, the preferred name described", async () => {
    const device = await openProfile();
    await userEvent.click(page.getByRole("link", { name: "Edit profile" }));
    await expect.poll(device.location).toBe(sheetUrl("basics"));
    await expect.element(page.getByRole("dialog", { name: "Edit profile" })).toBeVisible();
    await expect.element(field("name")).toHaveValue(JUNE.name);
    await expect.element(field("preferredName")).toHaveValue(JUNE.preferredName);
    await expect.poll(() => postedDay("dateOfBirth")).toBe(JUNE.dateOfBirth);
    await expect.element(getByCss('[role=dialog] [name="codeStatus"][value="dnr"]')).toBeChecked();
    await expect.element(field("bloodType")).toHaveValue("A+");
    await expect.element(field("primaryLanguage")).toHaveValue("English");
    await expect.element(field("pronouns")).toHaveValue("she/her");
    const help = ((await field("preferredName").findElement()).getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent?.trim())
      .join("|");
    expect(help.replaceAll("|", "")).not.toBe("");
    const unlabelled = [
      ...document.querySelectorAll<HTMLElement>(
        "[role=dialog] input:not([type=radio], [type=hidden], [hidden], [aria-hidden] *), [role=dialog] select, [role=dialog] textarea",
      ),
    ].filter((el) => !document.querySelector(`label[for="${el.id}"]`));
    expect(unlabelled).toEqual([]);
  });

  test("a caretaker clearing a basic removes its line, and closing lands on the profile", async () => {
    const device = await openProfile({ role: "caretaker", url: sheetUrl("basics") });
    await expect.element(field("name")).toBeInTheDocument();
    await userEvent.fill(page.getByRole("textbox", { name: "Pronouns" }), "");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.element(getByCss("main [data-basic=pronouns]")).not.toBeInTheDocument();
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([
      expect.objectContaining({ pronouns: null, primaryLanguage: "English" }),
    ]);
  });

  test("a half-typed birthday is asked about, not sent as none: the date says so, takes focus and keeps the typed part; clearing it clears the error; finishing it saves", async () => {
    const device = await openProfile({ url: sheetUrl("basics") });
    await expect.poll(() => postedDay("dateOfBirth")).toBe(JUNE.dateOfBirth);
    const birthdayError = () => dayError("dateOfBirth");
    const save = page.getByRole("button", { name: "Save" });
    // Its month deleted.
    await blankPart("dateOfBirth", "month");
    await userEvent.click(save);
    await expect.poll(() => birthdayError()).toBe(textOf(common)("kit.dayUnfinished"));
    await expect.poll(() => document.activeElement).toBe(dayPart("dateOfBirth", "month"));
    expect(dayPart("dateOfBirth", "year")?.dataset.placeholder).toBeUndefined();
    await device.settle();
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([]);
    // The rest deleted too.
    await blankPart("dateOfBirth", "day");
    await blankPart("dateOfBirth", "year");
    await expect.poll(() => birthdayError()).toBeFalsy();

    // Only a month typed, then the day and year.
    (await found(() => dayPart("dateOfBirth", "month"))).focus();
    await userEvent.keyboard("03");
    await userEvent.click(save);
    await expect.poll(() => birthdayError()).toBe(textOf(common)("kit.dayUnfinished"));
    await userEvent.keyboard("021941");
    await expect.poll(() => birthdayError()).toBeFalsy();
    await userEvent.click(save);
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([
      expect.objectContaining({ dateOfBirth: "1941-03-02" }),
    ]);
  });

  test("an empty name is refused on its field, which takes focus, and nothing is sent; then a save sends one updateRecipient, closes the sheet, and the page shows the change", async () => {
    const device = await openProfile();
    await userEvent.click(page.getByRole("link", { name: "Edit profile" }));
    await expect.element(field("name")).toBeInTheDocument();
    await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "  ");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => errorOf(field("name").query())).toBeTruthy();
    await expect.element(field("name")).toHaveAttribute("aria-invalid", "true");
    await expect.element(field("name")).toHaveFocus();
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([]);
    await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), JUNE.name);
    await userEvent.fill(page.getByRole("textbox", { name: "Preferred name" }), "Nana June");
    await userEvent.click(page.getByRole("radio", { name: "Full code" }));
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Blood type" }), "A-");
    await userEvent.fill(page.getByRole("textbox", { name: "Primary language" }), "Spanish");
    await userEvent.fill(page.getByRole("textbox", { name: "Pronouns" }), "they/them");
    await userEvent.click(page.getByRole("button", { name: "Save" }));

    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.poll(sheet).toBeNull();
    await device.settle();
    expect(h1()).toBe("Nana June");
    expect(basicsLines()).toMatchObject({
      codeStatus: "Full code",
      primaryLanguage: "Spanish",
      pronouns: "they/them",
    });
    expect(basicsLines().bloodType).toMatch(/^A−/);
    await expect.element(getByCss("main [data-note]")).toHaveTextContent(JUNE.notes);
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([
      {
        groupId: TEST_GROUP.id,
        name: JUNE.name,
        preferredName: "Nana June",
        dateOfBirth: JUNE.dateOfBirth,
        codeStatus: "fullCode",
        bloodType: "A-",
        primaryLanguage: "Spanish",
        pronouns: "they/them",
      },
    ]);
  });
});

describe("the Note for helpers sheet", () => {
  test("starts from the saved note; a save sends the note alone, and the page shows it", async () => {
    const device = await openProfile({ role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: "Edit note for helpers" }));
    await expect.poll(device.location).toBe(sheetUrl("note"));
    const note = page.getByRole("textbox", { name: "Note for helpers" });
    await expect.element(note).toHaveValue(JUNE.notes);
    await userEvent.fill(note, "Uses a walker indoors.");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.element(getByCss("main [data-note]")).toHaveTextContent("Uses a walker indoors.");
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([
      { groupId: TEST_GROUP.id, notes: "Uses a walker indoors." },
    ]);
  });
});

describe("the Contact sheet", () => {
  test("starts from the device's copy; a bad number is refused on its field, focused, with nothing sent; a save of phones and email is one call, the sheet closes and the card shows them", async () => {
    const device = await openProfile({ role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: "Edit contact" }));
    await expect.poll(device.location).toBe(sheetUrl("contact"));
    await expect.element(page.getByRole("dialog", { name: "Edit contact" })).toBeVisible();
    const numbers = () => [
      ...document.querySelectorAll<HTMLInputElement>('[role=dialog] [name="phoneNumber"]'),
    ];
    expect(numbers().map((n) => n.value)).toEqual(["(555) 010-7100"]);
    // The label is one text box that suggests the usual kinds.
    const label = document.querySelector<HTMLInputElement>('[role=dialog] input[name="phoneLabel"]');
    expect([...(label?.list?.options ?? [])].map((o) => o.value)).toEqual(PHONE_LABELS);
    await expect.element(field("email")).toHaveValue(DETAILS.email);
    expect(document.querySelector('[role=dialog] [name="address"]')).toBeNull();

    await userEvent.click(page.getByRole("button", { name: /Add a phone number/ }));
    await expect.poll(() => numbers().length).toBe(2);
    await userEvent.fill(field("phoneLabel").nth(1), "Mobile");
    await userEvent.fill(field("phoneNumber").nth(1), "call her");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => errorOf(field("phoneNumber").nth(1).query())).toBeTruthy();
    await expect.element(field("phoneNumber").nth(1)).toHaveFocus();
    expect(device.calls.of("careGroup.updateRecipientDetails")).toEqual([]);

    await userEvent.fill(field("phoneNumber").nth(1), "(555) 010-7199");
    await userEvent.fill(field("email"), "june.m@example.com");
    await userEvent.click(page.getByRole("button", { name: "Save" }));

    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.poll(sheet).toBeNull();
    await device.settle();
    expect(contactLinks()).toEqual(
      expect.arrayContaining([
        "call=tel:5550107199",
        "text=sms:5550107199",
        "email=mailto:june.m@example.com",
      ]),
    );
    expect(device.calls.of("careGroup.updateRecipientDetails")).toEqual([
      {
        groupId: TEST_GROUP.id,
        phones: [
          { label: "Home", number: "(555) 010-7100" },
          { label: "Mobile", number: "(555) 010-7199" },
        ],
        email: "june.m@example.com",
      },
    ]);
  });
});

describe("the Insurance sheet", () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>("[role=dialog] li[data-plan-row]")];
  const inRow = (i: number, name: string) =>
    getByCss("[role=dialog] li[data-plan-row]").nth(i).getByCss(`[name$=".${name}"]`);

  test("starts from the device's plans, primary first, every field labelled; a plan removed and one added (as secondary); without a member ID it's refused on that field; then one save", async () => {
    const device = await openProfile({ role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: "Edit insurance" }));
    await expect.poll(device.location).toBe(sheetUrl("insurance"));
    await expect.poll(() => rows().length).toBe(2);
    expect(rows().map((r) => r.querySelector<HTMLInputElement>('[name$=".insurer"]')?.value)).toEqual([
      "Medicare",
      "Example Mutual Health",
    ]);
    expect(rows().map((r) => r.querySelector<HTMLInputElement>('[name$=".rank"]:checked')?.value)).toEqual([
      "primary",
      "secondary",
    ]);
    expect(rows()[0]?.querySelector("legend")?.textContent?.trim()).toBe("Plan 1");
    const unlabelled = [
      ...document.querySelectorAll<HTMLInputElement>(
        "[role=dialog] input:not([type=radio]):not([type=hidden])",
      ),
    ].filter((el) => !document.querySelector(`label[for="${el.id}"]`));
    expect(unlabelled).toEqual([]);

    await userEvent.click(page.getByRole("button", { name: "Remove plan 2" }));
    await expect.poll(() => rows().length).toBe(1);
    await userEvent.click(page.getByRole("button", { name: "Add a plan" }));
    await expect.poll(() => rows().length).toBe(2);
    expect(rows()[1]?.querySelector<HTMLInputElement>('[name$=".rank"]:checked')?.value).toBe("secondary");
    await userEvent.fill(inRow(0, "memberId"), "MC-200300");
    await userEvent.fill(inRow(1, "insurer"), "Lakeside Health Plan");
    await userEvent.fill(inRow(1, "groupNumber"), "GRP-1");
    await userEvent.fill(inRow(1, "phone"), "(555) 010-7399");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => errorOf(inRow(1, "memberId").query())).toBeTruthy();
    await expect.element(inRow(1, "memberId")).toHaveFocus();
    expect(device.calls.of("careGroup.updateRecipientDetails")).toEqual([]);

    await userEvent.fill(inRow(1, "memberId"), "LHP-0042");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.poll(sheet).toBeNull();
    await device.settle();
    const shown = plans();
    expect(shown.map((p) => [p.rank, p.memberId])).toEqual([
      ["primary", "MC-200300"],
      ["secondary", "LHP-0042"],
    ]);
    expect(shown[1]).toMatchObject({ group: "GRP-1", call: "tel:5550107399" });
    expect(shown[1]?.title).toMatch(/Lakeside Health Plan$/);
    const sent = device.calls.of("careGroup.updateRecipientDetails") as { insurance: unknown[] }[];
    expect(sent).toHaveLength(1);
    expect(sent[0]?.insurance).toEqual([
      expect.objectContaining({ insurer: "Medicare", memberId: "MC-200300", rank: "primary" }),
      expect.objectContaining({ insurer: "Lakeside Health Plan", memberId: "LHP-0042", rank: "secondary" }),
    ]);
  });
});
