import { NOTE_FRAGMENT, NOTE_PHOTO_NODE } from "@caretook/data/domain";
import { afterEach, describe, expect, test, vi } from "vitest";
import * as Y from "yjs";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, hoursAgo, TEST_GROUP } from "../../../../../test/fixtures";
import { encodeNoteDoc, noteText } from "~/lib/live-notes/noteYjs";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../profile/documentsWorld";
import * as timeline from "../timeline/route";
import * as entryRoute from "./route";

// Print from a note's or event's ⋯ menu, for everyone: the print view holds
// the title, time, place, With providers and text, and is all that prints
// (hidden on screen); a row's Print opens the page, which prints once. How
// it looks on paper is a by-hand check at landing.

const GROUP = TEST_GROUP.id;
const entryPath = (id: string) => `/app/groups/${GROUP}/entries/${id}`;
const TIMELINE = `/app/groups/${GROUP}/timeline`;
const ROUTES = [
  { path: "/app/groups/:groupId/timeline", module: timeline },
  { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
];

const LARK = fx.provider({ name: "Dr. Mira Lark", address: "12 Elm Street\nSpringfield" });
const PT = fx.provider({ name: "Jo Park", specialty: "Physical therapy" });
const VISIT = fx.event({
  title: "Visit with Dr. Lark",
  occurredAt: at(new Date(Date.now() - 20 * 60_000)),
  text: "Blood pressure is better.\n• Keep the dose\n• Recheck in May",
});
const NOTE = fx.note({ title: null, text: "Slept well", occurredAt: at(new Date(Date.now() - 10 * 60_000)) });
const world = () => [
  LARK,
  PT,
  VISIT,
  fx.link(VISIT.id, LARK.id, { createdAt: hoursAgo(2) }),
  fx.link(VISIT.id, PT.id),
  NOTE,
];
const VIEW = () => document.querySelector<HTMLElement>("[data-print-entry]");
const part = (name: string) => VIEW()?.querySelector(`[data-print="${name}"]`)?.textContent ?? null;
const MENU = () =>
  document.querySelector<HTMLButtonElement>(
    'main header [data-region="actions"] button[aria-label^="Actions for"]',
  );
const menuItem = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) => m.textContent?.trim() === text);
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());

const printed = () => vi.spyOn(window, "print").mockImplementation(() => undefined);
afterEach(() => vi.restoreAllMocks());

describe("the print view", () => {
  test("an event's: title, time, its provider's address as the place, With, and the text; hidden on screen", async () => {
    await renderWithDevice({ route: ROUTES, url: entryPath(VISIT.id), fixtures: world() });
    await waitUntil(() => !!part("text")?.includes("Recheck in May"), "the print view");
    await expect.poll(() => part("title")).toBe("Visit with Dr. Lark");
    await expect.poll(() => part("time")).toMatch(/^Event · Today, /);
    await expect.poll(() => part("place")).toContain("12 Elm Street, Springfield");
    expect(part("place")).toContain("Dr. Mira Lark");
    await expect.poll(() => part("with")).toContain("Dr. Mira Lark, Jo Park");
    expect(
      [...(await found(VIEW)).querySelectorAll("[data-print=text] li")].map((li) => li.textContent),
    ).toEqual(["Keep the dose", "Recheck in May"]);
    expect(getComputedStyle(await found(VIEW)).display).toBe("none");
    // On paper the page's controls give way to it.
    expect(document.querySelector<HTMLElement>("main > div.print\\:hidden")).toBeTruthy();
  });

  test("a typed place wins, and a note has no place or With", async () => {
    const typed = fx.event({ title: "Lab", place: "Main St Lab", text: "Fasting" });
    const device = await renderWithDevice({
      route: ROUTES,
      url: entryPath(typed.id),
      fixtures: [world(), typed, fx.link(typed.id, LARK.id)],
    });
    await waitUntil(() => part("text") === "Fasting");
    await expect.poll(() => part("place")).toContain("Main St Lab");
    expect(part("place")).not.toContain("Dr. Mira Lark");
    await device.screen.unmount();
    await renderWithDevice({ route: ROUTES, url: entryPath(NOTE.id), fixtures: world() });
    await waitUntil(() => part("text") === "Slept well");
    await expect.poll(() => part("title")).toBe("Note");
    expect([part("place"), part("with")]).toEqual([null, null]);
  });
});

describe("Print in the ⋯ menu", () => {
  test("a writer's event menu has Print before Delete; it prints the page", async () => {
    const print = printed();
    await renderWithDevice({ route: ROUTES, url: entryPath(VISIT.id), fixtures: world(), role: "caretaker" });
    await waitUntil(() => !!MENU());
    await userEvent.click(await found(MENU));
    await waitUntil(() => !!menuItem("Print"), "the menu");
    expect(menuItems().slice(-2)).toEqual(["Print", "Delete"]);
    await userEvent.click(await found(() => menuItem("Print")));
    expect(print).toHaveBeenCalledTimes(1);
  });

  test("a viewer's is Print alone, and it prints", async () => {
    const print = printed();
    await renderWithDevice({ route: ROUTES, url: entryPath(NOTE.id), fixtures: world(), role: "viewer" });
    await waitUntil(() => !!MENU());
    await userEvent.click(await found(MENU));
    await waitUntil(() => !!menuItem("Print"), "the menu");
    expect(menuItems()).toEqual(["Print"]);
    await userEvent.click(await found(() => menuItem("Print")));
    expect(print).toHaveBeenCalledTimes(1);
  });

  test("a timeline row's Print opens the page, which prints once and drops ?print", async () => {
    const print = printed();
    const device = await renderWithDevice({
      route: ROUTES,
      url: TIMELINE,
      fixtures: world(),
      role: "viewer",
    });
    const actions = () =>
      [...document.querySelectorAll<HTMLButtonElement>('ol button[aria-label^="Actions for event"]')][0];
    await waitUntil(() => !!actions(), "the event's ⋯");
    await userEvent.click(await found(actions));
    await waitUntil(() => !!menuItem("Print"), "the menu");
    await userEvent.click(await found(() => menuItem("Print")));
    await expect.poll(() => print.mock.calls.length).toBe(1);
    await expect.poll(() => device.location()).toBe(entryPath(VISIT.id));
    await expect.poll(() => part("title")).toBe("Visit with Dr. Lark");
    await device.settle();
    expect(print).toHaveBeenCalledTimes(1);
  });
});

describe("a photo in the note", () => {
  const PHOTO_ID = "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f21";
  // A paragraph, a photo, then a paragraph, as the editor stores them.
  const photoNote = () => {
    const doc = new Y.Doc();
    const root = doc.getXmlFragment(NOTE_FRAGMENT);
    const lines = ["Rash on the left arm", "Smaller than Monday"].map((words) => {
      const p = new Y.XmlElement("paragraph");
      const t = new Y.XmlText();
      p.push([t]);
      t.insert(0, words);
      return p;
    });
    const photo = new Y.XmlElement(NOTE_PHOTO_NODE);
    root.push([lines[0]!, photo, lines[1]!]);
    photo.setAttribute("id", PHOTO_ID);
    const note = fx.note({ occurredAt: at(new Date(Date.now() - 10 * 60_000)) });
    return { note, doc };
  };
  const open = async (stored: boolean) => {
    const { note, doc } = photoNote();
    const store = newDocumentStore();
    if (stored)
      store.documents.push(await sealDocument(store, { id: PHOTO_ID, kind: "other", name: "Rash" }));
    await renderWithDevice({
      route: ROUTES,
      url: entryPath(note.id),
      role: "caretaker",
      connected: true,
      api: documentHandlers(store, "caretaker", async () => undefined),
      fixtures: [
        note,
        fx.document({ ownerId: note.id, text: noteText(doc), snapshot: encodeNoteDoc(doc) }),
        documentRows(store, "caretaker"),
      ],
    });
  };
  const order = () =>
    [...(VIEW()?.querySelectorAll("[data-print=text] p, [data-print=text] img") ?? [])].map((el) =>
      el.tagName === "IMG" ? "photo" : el.textContent,
    );

  test("prints the photo's decrypted preview between the paragraphs", async () => {
    await open(true);
    await waitUntil(() => !!VIEW()?.querySelector("[data-print=text] img"), "the photo's preview");
    const img = VIEW()!.querySelector<HTMLImageElement>("[data-print=text] img")!;
    await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
    // The seeded preview is drawn 64 wide.
    expect(img.naturalWidth).toBe(64);
    expect(order()).toEqual(["Rash on the left arm", "photo", "Smaller than Monday"]);
  });

  test("a photo with no file on the device prints as the photo line", async () => {
    await open(false);
    await waitUntil(() => !!VIEW()?.querySelector("[data-print=text] [data-note-photo]"), "the photo line");
    expect(VIEW()!.querySelector("[data-print=text] img")).toBeNull();
    expect(order()).toEqual(["Rash on the left arm", "Photo", "Smaller than Monday"]);
  });
});
