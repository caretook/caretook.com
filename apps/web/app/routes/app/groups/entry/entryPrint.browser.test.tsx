import { encodeNoteDoc, NOTE_FRAGMENT, NOTE_PHOTO_NODE, noteText } from "@caretook/data/domain";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as Y from "yjs";
import { found, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, hoursAgo, TEST_GROUP } from "../../../../../test/fixtures";
import { PRINT_PARAM } from "~/lib/live-notes/urls";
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
    // Untitled: named by its text's start, as rows name it.
    await expect.poll(() => part("title")).toBe("Slept well");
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
  const LINES = ["Rash on the left arm", "Smaller than Monday"];
  const PHOTO = "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f21";
  /** A note holding a paragraph, the photo, then a paragraph, as the editor stores them. */
  const photoNote = () => {
    const doc = new Y.Doc();
    const texts = LINES.map(() => new Y.XmlText());
    const [before, after] = texts.map((t) => {
      const p = new Y.XmlElement("paragraph");
      p.push([t]);
      return p;
    });
    const photo = new Y.XmlElement(NOTE_PHOTO_NODE);
    doc.getXmlFragment(NOTE_FRAGMENT).push([before!, photo, after!]);
    texts.forEach((t, i) => t.insert(0, LINES[i]!));
    photo.setAttribute("id", PHOTO);
    const note = fx.note({ occurredAt: hoursAgo(1 / 6) });
    return {
      note,
      doc: fx.document({ ownerId: note.id, text: noteText(doc), snapshot: encodeNoteDoc(doc) }),
    };
  };
  /** The print view's note, in order: its paragraphs' text, a drawn preview, a photo-icon line. */
  const printed = () =>
    [...(VIEW()?.querySelectorAll("[data-print=text] p, [data-print=text] img") ?? [])].map((el) => {
      if (el instanceof HTMLImageElement) return el.complete && el.naturalWidth > 0 ? "preview" : "not drawn";
      return el.hasAttribute("data-note-photo") ? "photo line" : el.textContent;
    });

  /** Opens the note to print (`?print=1`, a row's Print) with the photo on `fileOn`; what printed. */
  const printOnOpen = async (fileOn: "this note" | "another note") => {
    const { note, doc } = photoNote();
    const other = fx.note({ occurredAt: hoursAgo(1) });
    const store = newDocumentStore();
    const entryId = fileOn === "this note" ? note.id : other.id;
    store.documents.push(await sealDocument(store, { id: PHOTO, kind: "entry", entryId, name: "Rash" }));
    let atPrint: unknown[] = [];
    const print = vi.spyOn(window, "print").mockImplementation(() => {
      atPrint = printed();
    });
    // The preview's link is held until the page is up, as a slow network would.
    const api = documentHandlers(store, "caretaker", () => Promise.resolve());
    let release = () => undefined as void;
    const up = new Promise<void>((resolve) => (release = resolve));
    await renderWithDevice({
      route: ROUTES,
      url: `${entryPath(note.id)}?${PRINT_PARAM}=1`,
      role: "caretaker",
      connected: true,
      api: {
        ...api,
        "documents.previewLinks": (input: unknown) => up.then(() => api["documents.previewLinks"](input)),
      },
      fixtures: [other, note, doc, documentRows(store, "caretaker")],
    });
    await waitUntil(() => printed().length === 3, "the print view");
    release();
    await expect.poll(() => print.mock.calls.length).toBe(1);
    return atPrint;
  };

  test("a page opened to print waits for the photo's preview, between the paragraphs", async () => {
    expect(await printOnOpen("this note")).toEqual([LINES[0], "preview", LINES[1]]);
  });

  test("another note's photo copied in prints as the photo line", async () => {
    expect(await printOnOpen("another note")).toEqual([LINES[0], "photo line", LINES[1]]);
  });
});
