import type { Route } from "./+types/route";
import type { DeviceRoute } from "../../../../../test/device";

import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { SyncDb } from "~/lib/sync";
import { recentlyViewed } from "~/lib/core/recentlyViewed";
import { shellText } from "@caretook/data/i18n";
import { alreadyIn, copiedTo, copyTitle, notesStayIn } from "~/lib/providers/importWording";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, providerPlace, TEST_USER } from "../../../../../test/fixtures";
import {
  ALVAREZ,
  contactLinks,
  CORNERSTONE,
  directory,
  entryUrl,
  FORM,
  formButton,
  LINDQVIST,
  MERCY,
  NOTES,
  PATEL,
  pageHeader,
  PICKUP,
  PICKUP_2,
  PICKUP_LINKS,
  PROVIDER_ROUTES,
  providerUrl,
  SECOND_GROUP,
  secondGroup,
  SHEET,
  WESTSIDE,
} from "../providers/providerWorld";
import * as providerRoute from "./route";

// A provider's page on the test device (providers.mjs's page steps): the
// header's badges and details, every contact action, the shared notes
// (writable for writers, read-only for viewers), a clinician's practice as
// a link, Edit opening the directory's sheet and Cancel coming back, the
// notes' document made on the first keystroke, who else is writing (as
// another device's edits arrive by sync), the linked entries newest first,
// and the 404s (deleted, another group's, a non-member). Two browsers
// typing into one document and merging offline edits is live-notes.mjs's.

/** Back (history −1), as the browser's button does: proves Cancel went back, not forward. */
let back: () => Promise<void> | void = () => {};
function BackProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    back = () => navigate(-1);
  }, [navigate]);
  return null;
}
function ProviderWithBack(props: Route.ComponentProps) {
  const Provider = providerRoute.default;
  return (
    <>
      <BackProbe />
      <Provider {...props} />
    </>
  );
}
const ROUTES: DeviceRoute[] = PROVIDER_ROUTES.map((r) =>
  r.module === providerRoute ? { ...r, module: { ...providerRoute, default: ProviderWithBack } } : r,
);

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: ROUTES, url, fixtures: [directory(), SAM, secondGroup()], ...options });

const DETAILS_EDIT = () => document.querySelector<HTMLAnchorElement>("main a[data-edit-details]");
const detail = (name: string) => document.querySelector<HTMLElement>(`main [data-detail="${name}"]`);
const notFound = () => page.getByRole("heading", { level: 1, name: "Not found" });
const mainText = () => document.querySelector<HTMLElement>("main")?.innerText ?? "";

/** The mentions in the notes, and what's typed to make one. */
const mentionChips = () =>
  [...document.querySelectorAll<HTMLElement>(".ProseMirror [data-mention]")].map((m) => ({
    id: m.dataset.mention!,
    text: m.textContent.trim(),
    href: m.querySelector("a")?.getAttribute("href") ?? null,
  }));
const shown = () =>
  [...document.querySelectorAll<HTMLElement>('[data-mention-popup] [role="option"]')].map(
    (o) => o.firstElementChild!.textContent,
  );
const typeInNotes = async (text: string) => {
  await waitUntil(() => !!NOTES()?.textContent?.includes("level 2"), "the notes");
  await userEvent.click(await found(NOTES));
  await waitUntil(() => document.activeElement === NOTES(), "the editor focused");
  await userEvent.keyboard(text);
};
const entryLinks = async (device: Awaited<ReturnType<typeof open>>) => ({
  rows: (await device.query("SELECT id FROM timeline_entry_provider")).length,
  queued: (await device.queued()).filter((w) => w.type === "timeline_entry_provider"),
});

describe("the page", () => {
  test("a practice: its Primary star, type and specialty, every contact action (each number with its label, the address in maps, the website), and its notes, writable; others writing (synced from their devices) show as avatars, never yourself; Edit opens the directory's sheet, filled in; Cancel goes back to the page; in its notes, @ picks a provider (a chip linking to their page) and the add row adds a clinician in this group and mentions it, neither linking an entry", async () => {
    const device = await open(providerUrl(WESTSIDE.id), { role: "caretaker" });
    const avatars = () =>
      [...document.querySelectorAll<HTMLElement>('main header [data-region="editors"] [data-person]')].map(
        (el) => el.dataset.person,
      );
    await waitUntil(() => !!NOTES()?.textContent?.includes("level 2"), "the notes");
    expect(avatars()).toEqual([]);
    expect(pageHeader()).toMatchObject({
      h1: "Westside Family Medicine",
      badges: [],
      details: "Practice · Primary care",
      places: [],
    });
    expect(document.querySelector('main header [data-region="media"] [data-primary]')).not.toBeNull();
    expect(document.querySelector("main header [data-primary-word]")?.textContent).toBe("Primary");
    expect(contactLinks()).toEqual([
      [
        "map",
        "https://www.google.com/maps/search/?api=1&query=1200%20Westside%20Ave%2C%20Suite%20300%2C%20Springfield%2C%20CA%2090000",
      ],
      ["call", "tel:5550102200"],
      ["call", "tel:5550102210"],
      ["website", "https://westsidefamily.example/"],
    ]);
    // The map link opens outside the app, safely.
    const map = document.querySelector<HTMLAnchorElement>(
      'main [data-provider-details] a[data-action="map"]',
    );
    expect(map?.target).toBe("_blank");
    expect(map?.rel).toBe("noopener noreferrer");
    const calls = [
      ...document.querySelectorAll<HTMLElement>('main [data-provider-details] a[data-action="call"]'),
    ].map((a) => a.getAttribute("aria-label"));
    expect(calls[0]).toBe("Call Westside Family Medicine, front desk");
    // Their fax only shows.
    expect(document.querySelector("main [data-detail=phone]")?.textContent).toContain("(555) 010-2201");
    expect(calls[1]).toContain("nurse line");
    await expect.poll(() => NOTES()?.getAttribute("contenteditable")).toBe("true");
    expect(
      document.querySelector<HTMLElement>('main [role=toolbar][aria-label="Formatting"]'),
    ).not.toBeNull();
    // Edit is under the details, and in the ⋯ with Manage tags and Copy.
    expect(DETAILS_EDIT()?.getAttribute("href")).toBe(`${providerUrl(WESTSIDE.id)}/edit`);
    await openActions();
    expect(menuItems()).toEqual(["Edit", "Manage tags", "Copy to another group"]);
    expect(document.querySelectorAll("[role=menuitem] svg")).toHaveLength(3);
    // The page's chips are plain.
    expect(
      document.querySelector("main header [data-quick-tag-add], main header [data-tag-remove]"),
    ).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.poll(menuItems).toEqual([]);

    await device.sync(
      fx.document({
        ownerId: WESTSIDE.id,
        subject: "provider",
        text: "Park on level 2 of the garage; ask for Rosa at the front desk.",
        editors: JSON.stringify({ [SAM.id]: at(), [TEST_USER.id]: at() }),
      }),
    );
    await expect.poll(avatars).toEqual([SAM.id]);
    await openActions();
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    await waitUntil(() => !!FORM(), "the edit sheet");
    expect(device.location()).toBe(`${providerUrl(WESTSIDE.id)}/edit`);
    await expect
      .poll(() => FORM()?.querySelector<HTMLInputElement>('[name="name"]')?.value)
      .toBe("Westside Family Medicine");
    await userEvent.click(await found(() => formButton("Cancel")));
    await expect.poll(() => !SHEET() && device.location()).toBe(providerUrl(WESTSIDE.id));
    await expect
      .element(page.getByRole("heading", { level: 1, name: "Westside Family Medicine" }))
      .toBeVisible();
    // Cancel went back: the page before it is the start.
    // The navigation's promise settles once it's done (at once when there's nothing to go back to).
    await back();
    await device.settle();
    expect(device.location()).toBe(providerUrl(WESTSIDE.id));

    // In its notes, @ picks a provider (a chip linking to their page); neither that nor the add row links an entry.
    await typeInNotes(" Ask @alva");
    await waitUntil(() => shown().length === 2, "the match and the add row");
    expect(shown()).toEqual(["Dr. Elena Alvarez", 'Add "alva" as a contact']);
    await userEvent.keyboard("{Enter}");
    await waitUntil(() => mentionChips().length === 1, "the chip");
    expect(mentionChips()).toEqual([
      { id: ALVAREZ.id, text: "Dr. Elena Alvarez", href: providerUrl(ALVAREZ.id) },
    ]);
    await expect
      .poll(async () => (await device.queued()).map((w) => w.type))
      .toEqual(expect.arrayContaining(["note_update"]));
    expect(await entryLinks(device)).toEqual({ rows: PICKUP_LINKS.length, queued: [] });
    await userEvent.keyboard(" Front desk: @Rosa Lind");
    await waitUntil(() => shown().includes('Add "Rosa Lind" as a contact'), "the add row");
    expect(shown()).toEqual(['Add "Rosa Lind" as a contact']);
    await userEvent.keyboard("{Enter}");
    await waitUntil(() => mentionChips().length === 2, "the second chip");
    const [made] = await device.query<{ id: string; type: string; group_id: string }>(
      "SELECT id, type, group_id FROM provider WHERE name = ?",
      ["Rosa Lind"],
    );
    expect(made).toMatchObject({ type: "clinician", group_id: WESTSIDE.row.group_id });
    await expect.poll(mentionChips).toEqual([
      { id: ALVAREZ.id, text: "Dr. Elena Alvarez", href: providerUrl(ALVAREZ.id) },
      { id: made!.id, text: "Rosa Lind", href: providerUrl(made!.id) },
    ]);
    expect((await device.queued()).some((w) => w.type === "provider" && w.id === made!.id)).toBe(true);
    expect(await entryLinks(device)).toEqual({ rows: PICKUP_LINKS.length, queued: [] });
  });

  test("a clinician: both numbers and the email, her practice as a link that opens its page; with no links shows an empty line and no rows; whose practice is deleted (and scrubbed) elsewhere it goes; at two places both are links, A to Z", async () => {
    const device = await open(providerUrl(ALVAREZ.id));
    await waitUntil(
      () => !!document.querySelector<HTMLElement>("main [data-provider-details] a[data-place-link]"),
      "the practice link",
    );
    const header = pageHeader();
    expect(header.details).toBe("Clinician · Internal medicine");
    expect(header.places).toEqual([providerUrl(WESTSIDE.id)]);
    expect(contactLinks()).toEqual([
      ["call", "tel:5550102200,214"],
      ["call", "tel:5550102299"],
      ["email", "mailto:e.alvarez@westsidefamily.example"],
    ]);
    await expect.poll(() => NOTES()?.textContent).toContain("through the portal");

    await userEvent.click(getByCss("main [data-provider-details] a[data-place-link]"));
    await expect.poll(() => device.location()).toBe(providerUrl(WESTSIDE.id));
    await expect
      .element(page.getByRole("heading", { level: 1, name: "Westside Family Medicine" }))
      .toBeVisible();

    // Back on the clinician's page.
    await back();
    await waitUntil(
      () => !!document.querySelector<HTMLElement>("main [data-provider-details] a[data-place-link]"),
      "the practice link",
    );
    // With no links: the section's empty line and no rows.
    const linked = () => document.querySelector<HTMLElement>("main [data-linked-entries]");
    await found(() => linked()?.querySelector(":scope > div > div > p"));
    expect(linked()?.querySelector("li")).toBeNull();
    await device.sync(
      fx.provider({ id: WESTSIDE.id, type: "practice", name: "", specialty: null, deletedAt: at() }),
    );
    await waitUntil(
      () => !document.querySelector<HTMLElement>("main [data-provider-details] a[data-place-link]"),
      "the practice unlinked",
    );
    expect(mainText()).not.toContain(shellText.text.removedProvider);

    await device.sync(WESTSIDE);
    await device.sync(providerPlace(ALVAREZ.id, MERCY.id));
    await expect.poll(() => pageHeader().places).toEqual([providerUrl(MERCY.id), providerUrl(WESTSIDE.id)]);
    // Each place lists her.
    for (const place of [MERCY, WESTSIDE]) {
      await userEvent.click(getByCss(`main [data-provider-details] a[href="${providerUrl(place.id)}"]`));
      await found(() =>
        document.querySelector(`main [data-people-here] li[data-provider-id="${ALVAREZ.id}"]`),
      );
      await back();
      await found(() => document.querySelector("main [data-provider-details] a[data-place-link]"));
    }
  });

  test("a mobile number can be texted, an office one only called; a place shows its hours", async () => {
    const SAM_ORTIZ = fx.provider({
      name: "Sam Ortiz",
      phones: [
        { label: "Office", number: "(555) 010-3000" },
        { label: "Mobile", number: "(555) 010-3001" },
      ],
      email: null,
      address: null,
    });
    const LAB = fx.provider({ type: "lab", name: "Riverbend Lab", hours: "Mon to Fri, 8 to 5" });
    const device = await open(providerUrl(SAM_ORTIZ.id), { fixtures: [directory(), SAM_ORTIZ, LAB] });
    await found(() => detail("phone"));
    expect(contactLinks()).toEqual([
      ["call", "tel:5550103000"],
      ["call", "tel:5550103001"],
      ["text", "sms:5550103001"],
    ]);
    expect(detail("hours")).toBeNull();
    await device.screen.unmount();
    await open(providerUrl(LAB.id), { fixtures: [directory(), LAB] });
    await expect.poll(() => detail("hours")?.textContent).toContain("Mon to Fri, 8 to 5");
  });

  test("someone saved by name alone shows no kind and no phone yet, and a writer's button opens the form; a missing phone alone isn't listed; a viewer has no button", async () => {
    const DEE = fx.provider({
      type: "person",
      name: "Dee Walker",
      specialty: null,
      phones: [],
      email: null,
      address: null,
      website: null,
    });
    const device = await open(providerUrl(DEE.id), { fixtures: [directory(), DEE] });
    await found(() => detail("kind"));
    expect(detail("phone")).not.toBeNull();
    expect(pageHeader().details ?? "").toBe("");
    await userEvent.click(await found(DETAILS_EDIT));
    await expect.poll(() => device.location()).toBe(`${providerUrl(DEE.id)}/edit`);
    await userEvent.click(await found(() => formButton("Cancel")));
    await expect.poll(() => device.location()).toBe(providerUrl(DEE.id));
    // Once anything is known, what isn't is left out.
    await device.sync(
      fx.provider({ id: DEE.id, type: "person", name: "Dee Walker", phones: [], email: "dee@example.com" }),
    );
    await expect.poll(() => detail("email")).not.toBeNull();
    expect([detail("kind"), detail("phone")]).toEqual([null, null]);
    await device.screen.unmount();

    await open(providerUrl(DEE.id), { fixtures: [directory(), DEE], role: "viewer" });
    await found(() => detail("kind"));
    expect(DETAILS_EDIT()).toBeNull();
  });

  test("the linked entries, newest first; a tap opens the entry", async () => {
    const device = await open(providerUrl(CORNERSTONE.id));
    // The timeline's rows (B-937): each opens by its stretched open link.
    const links = () =>
      [
        ...document.querySelectorAll<HTMLAnchorElement>(
          'main [data-linked-entries] li a[aria-label^="Open "]',
        ),
      ].map((a) => a.getAttribute("href"));
    await waitUntil(() => links().length === 2, "the linked entries");
    expect(links()).toEqual([entryUrl(PICKUP.id), entryUrl(PICKUP_2.id)]);
    await userEvent.click(getByCss(`main [data-linked-entries] li a[href="${entryUrl(PICKUP.id)}"]`));
    await expect.poll(() => device.location()).toBe(entryUrl(PICKUP.id));
  });
});

describe("the notes", () => {
  test("a provider with no notes opens an empty editor and no document; the first keystroke makes the provider's document (subject provider), queued to upload", async () => {
    const LANG = fx.provider({ name: "Dr. Ivo Lang", specialty: "Neurology" });
    const device = await open(providerUrl(LANG.id), { fixtures: [directory(), LANG] });
    await waitUntil(() => !!NOTES(), "the editor");
    await expect.poll(() => NOTES()?.textContent).toBe("");
    expect(await device.query("SELECT id FROM note_document WHERE id = ?", [LANG.id])).toEqual([]);

    await userEvent.click(await found(NOTES));
    await userEvent.keyboard("Park on level 3");
    await expect
      .poll(() =>
        device.query<{ subject: string; provider_id: string; entry_id: string | null }>(
          "SELECT subject, provider_id, entry_id FROM note_document WHERE id = ?",
          [LANG.id],
        ),
      )
      .toEqual([{ subject: "provider", provider_id: LANG.id, entry_id: null }]);
    await expect
      .poll(async () => (await device.queued()).map((w) => w.type))
      .toEqual(expect.arrayContaining(["note_document", "note_update"]));
  });

  test("a viewer reads them, read-only: not editable, no toolbar, and no Edit", async () => {
    await open(providerUrl(WESTSIDE.id), { role: "viewer" });
    await waitUntil(() => !!NOTES()?.textContent?.includes("level 2"));
    await expect.poll(() => NOTES()?.getAttribute("contenteditable")).toBe("false");
    await expect.poll(() => NOTES()?.getAttribute("aria-readonly")).toBe("true");
    expect(document.querySelector<HTMLElement>('main [role=toolbar][aria-label="Formatting"]')).toBeNull();
    expect(ACTIONS()).toBeNull();
  });
});

/** The header's ⋯ (Copy to another group) and its items' names, once open. */
const ACTIONS = () => document.querySelector<HTMLButtonElement>("main header [data-provider-actions]");
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
const openActions = async () => {
  await userEvent.click(await found(ACTIONS));
  await waitUntil(() => menuItems().length > 0, "the ⋯ menu");
};

describe("Copy to another group", () => {
  const COPY = () => page.getByRole("menuitem", { name: "Copy to another group" });
  const STATUS = () =>
    document.querySelector<HTMLElement>("main [data-copy-status]")?.textContent?.trim() ?? "";
  const DIALOG = () => document.querySelector<HTMLDialogElement>("dialog.modal[open]");
  const dialogButton = (name: string) =>
    [...(DIALOG()?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === name);
  const secondNames = async (db: SyncDb) =>
    toProviders(await readRows(db, providersQuery(SECOND_GROUP.id)))
      .map((p) => p.name)
      .sort();

  test("Cancel copies nothing; a writer who writes in another group sees it; the dialog names the rule and the group, and copying adds the provider there, with its practice; someone else's delete with its Copy dialog open puts focus on the notice's link", async () => {
    const device = await open(providerUrl(ALVAREZ.id), { role: "caretaker" });
    await openActions();
    await userEvent.click(COPY());
    await waitUntil(() => !!DIALOG(), "the dialog");
    // Cancel copies nothing.
    await userEvent.click(await found(() => dialogButton("Cancel")));
    await waitUntil(() => !DIALOG(), "the dialog closing");
    expect(STATUS()).toBe("");
    expect(await secondNames(device.db)).toEqual(["Dr. Grace Lindqvist"]);
    await openActions();
    await userEvent.click(COPY());
    await waitUntil(() => !!DIALOG(), "the dialog");
    await expect.poll(() => DIALOG()?.textContent).toContain(copyTitle("Dr. Elena Alvarez"));
    await expect.poll(() => DIALOG()?.textContent).toContain(notesStayIn("Grandma June"));
    // One target: it's named and chosen.
    expect(page.getByRole("radio", { name: "Lou Lindqvist" })).toBeTruthy();
    await userEvent.click(await found(() => dialogButton("Copy")));
    await expect.poll(STATUS).toBe(copiedTo("Lou Lindqvist"));
    await expect.poll(DIALOG).toBeNull();
    await expect
      .poll(() => secondNames(device.db))
      .toEqual(["Dr. Elena Alvarez", "Dr. Grace Lindqvist", "Westside Family Medicine"]);

    // Its Copy dialog open as someone else deletes it: focus goes to the notice's link. Its menu and its notes
    // lose focus the same way as an entry's: entry.browser.test.tsx.
    await openActions();
    await userEvent.click(page.getByRole("menuitem", { name: "Copy to another group" }));
    await waitUntil(() => document.activeElement?.closest("dialog[open]"), "focus in the dialog");
    expect(document.activeElement).not.toBe(document.body);
    await device.sync({ ...ALVAREZ, row: { ...ALVAREZ.row, deleted_at: at() } });
    await focusIsOnNotice();
    await focusSettles(device);
    await focusIsOnNotice();
  });

  test("a provider already in the other group says so and copies nothing", async () => {
    const SAME = fx.provider({ groupId: SECOND_GROUP.id, name: "dr. samuel  patel" });
    const device = await open(providerUrl(PATEL.id), {
      role: "caretaker",
      fixtures: [directory(), SAM, secondGroup(), SAME],
    });
    await openActions();
    await userEvent.click(COPY());
    await waitUntil(() => !!DIALOG(), "the dialog");
    await userEvent.click(await found(() => dialogButton("Copy")));
    await expect.poll(STATUS).toBe(alreadyIn("Lou Lindqvist"));
    await device.settle();
    expect(await secondNames(device.db)).toEqual(["dr. samuel  patel", "Dr. Grace Lindqvist"].sort());
  });

  test("no ⋯ for a viewer; without another group to write in, the ⋯ lacks Copy", async () => {
    let device = await open(providerUrl(PATEL.id), { role: "viewer" });
    await waitUntil(() => !!NOTES(), "the page");
    expect(ACTIONS()).toBeNull();
    await device.screen.unmount();

    device = await open(providerUrl(PATEL.id), { role: "caretaker", fixtures: [directory(), SAM] });
    await waitUntil(() => !!NOTES(), "the page");
    await device.settle();
    // No copy target: the ⋯ still lists Edit and Manage tags, and no Copy.
    await openActions();
    expect(menuItems()).toEqual(["Edit", "Manage tags"]);
    await userEvent.keyboard("{Escape}");
    await device.screen.unmount();

    device = await open(providerUrl(PATEL.id), {
      role: "caretaker",
      fixtures: [directory(), SAM, secondGroup("viewer")],
    });
    await waitUntil(() => !!NOTES(), "the page");
    await device.settle();
    await openActions();
    expect(menuItems()).toEqual(["Edit", "Manage tags"]);
  });
});

describe("recently viewed (B-947)", () => {
  test("opening a provider records it for this user, newest first; opening it again moves it up", async () => {
    await open(providerUrl(WESTSIDE.id));
    await expect
      .element(page.getByRole("heading", { level: 1, name: "Westside Family Medicine" }))
      .toBeVisible();
    await expect.poll(() => recentlyViewed(TEST_USER.id)).toEqual([{ type: "provider", id: WESTSIDE.id }]);

    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>(`main a[href="${providerUrl(ALVAREZ.id)}"]`)),
    );
    await expect.poll(() => recentlyViewed(TEST_USER.id).map((r) => r.id)).toEqual([ALVAREZ.id, WESTSIDE.id]);

    await userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>("main [data-provider-details] a[data-place-link]"),
      ),
    );
    await expect.poll(() => recentlyViewed(TEST_USER.id).map((r) => r.id)).toEqual([WESTSIDE.id, ALVAREZ.id]);
  });
});

describe("Not found", () => {
  test("deleted from the sheet its own page opened, the list shows, with the Undo", async () => {
    const device = await open(providerUrl(PATEL.id));
    await userEvent.click(await found(DETAILS_EDIT));
    await userEvent.click(await found(() => formButton("Delete contact")));
    await expect.poll(() => device.location()).toMatch(/\/contacts$/);
    await waitUntil(() => !SHEET(), "the sheet closed");
    await expect.element(notFound()).not.toBeInTheDocument();
    await found(() => document.querySelector(`[data-provider-deleted="${PATEL.id}"] button`));
  });

  test.each([{ undone: false }, { undone: true }])(
    "Back from the list after that delete never lands on Not found (undone: $undone)",
    async ({ undone }) => {
      const device = await open(providerUrl(PATEL.id));
      await userEvent.click(await found(DETAILS_EDIT));
      const goBack = back;
      await userEvent.click(await found(() => formButton("Delete contact")));
      await waitUntil(() => !SHEET(), "the sheet closed");
      const undo = await found(() =>
        document.querySelector<HTMLElement>(`[data-provider-deleted="${PATEL.id}"] button`),
      );
      if (undone) {
        await userEvent.click(undo);
        await waitUntil(() => !undo.isConnected, "the contact restored");
      }
      await device.settle();
      // The navigation's promise settles once it's done.
      await goBack();
      await device.settle();
      expect(device.location()).toMatch(undone ? providerUrl(PATEL.id) : /\/contacts$/);
      await expect.element(notFound()).not.toBeInTheDocument();
    },
  );

  test("a deleted provider's URL is the 404, naming no one, and isn't recorded as recently viewed", async () => {
    const GONE = fx.provider({ name: "Dr. Gone Away", deletedAt: at() });
    await open(providerUrl(GONE.id), { fixtures: [directory(), GONE] });
    await expect.element(notFound()).toBeVisible();
    expect(mainText()).not.toContain("Gone Away");
    expect(recentlyViewed(TEST_USER.id)).toEqual([]);
  });

  test("another group's provider under this group's URL is the 404 with no names; under its own group it opens", async () => {
    const device = await open(providerUrl(LINDQVIST.id));
    await expect.element(notFound()).toBeVisible();
    expect(/Lindqvist|Audiology/.test(mainText())).toBe(false);
    await device.screen.unmount();

    await open(providerUrl(LINDQVIST.id, SECOND_GROUP.id));
    await expect.element(page.getByRole("heading", { level: 1, name: "Dr. Grace Lindqvist" })).toBeVisible();
  });

  test("a non-member's provider URL is the 404, with no names or notes", async () => {
    await open(providerUrl(WESTSIDE.id), { role: null, fixtures: [directory()] });
    await expect.element(notFound()).toBeVisible();
    expect(/Moreno|Westside|level 2/.test(mainText())).toBe(false);
  });
});

/** The deleted notice's way out, where focus goes once what had it is gone. */
const NOTICE_LINK = () => document.querySelector<HTMLElement>('main [role="alert"] a');
const focusIsOnNotice = () =>
  expect.poll(() => !!NOTICE_LINK() && document.activeElement === NOTICE_LINK()).toBe(true);
/** Once the page is still and a restore of focus has had its frames (React Aria's one, the sheet's two). */
const focusSettles = async (device: { settle: () => Promise<unknown> }) => {
  await device.settle();
  for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
};

describe("focus, when someone else deletes it", () => {
  const openIt = async () => {
    const device = await open(providerUrl(ALVAREZ.id), { role: "caretaker" });
    await found(ACTIONS);
    await found(() => document.querySelector<HTMLElement>("main .ProseMirror"));
    return device;
  };
  const deleteIt = (device: Awaited<ReturnType<typeof open>>) =>
    device.sync({ ...ALVAREZ, row: { ...ALVAREZ.row, deleted_at: at() } });

  test("a control that stays keeps focus", async () => {
    const device = await openIt();
    const stays = await found(() => document.querySelector<HTMLElement>("main a"));
    stays.focus();
    await deleteIt(device);
    await expect.poll(NOTICE_LINK).not.toBeNull();
    await focusSettles(device);
    expect(document.activeElement).toBe(stays);
  });
});
