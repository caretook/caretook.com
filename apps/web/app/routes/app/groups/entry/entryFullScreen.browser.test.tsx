import { beforeEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { shortHold } from "../../../../../test/holdTimers";
import { TITLE_COPY_PAUSE_MS } from "./useLiveEntry";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import * as entryRoute from "./route";

// B-765: a live note opens full screen. The same editor (its ProseMirror
// element, Yjs document and cursor) moves into a modal <dialog> over the
// page and back; Escape or the button returns, focus on the button.

const GROUP = TEST_GROUP.id;
const entryPath = (id: string) => `/app/groups/${GROUP}/entries/${id}`;
const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };

const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
const FULL = () => document.querySelector<HTMLDialogElement>("dialog[data-note-full-screen]");
const OPEN = () => document.querySelector<HTMLButtonElement>('button[aria-label="Open full screen"]');
const EXIT = () =>
  document.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Exit full screen"]');
const TOOLBAR = () => document.querySelector<HTMLElement>('[role=toolbar][aria-label="Formatting"]');
/** The editor frame's bar (the toolbar and the full-screen button; full screen, the title and avatars too). */
const BAR = () => document.querySelector<HTMLElement>("[data-note-bar]");
const BAR_TITLE = () => BAR()?.querySelector("h2");
/** The page's title field. */
const TITLE = () => document.querySelector<HTMLTextAreaElement>("main header textarea");
const BAR_AVATARS = () => [...(BAR()?.querySelectorAll("[data-person]") ?? [])];
/** The editor's frame while it reads as plain text (a note you can't edit, on the page). */
const PLAIN = () => document.querySelector<HTMLElement>("[data-note-plain]");
const EMPTY = () => document.querySelector<HTMLElement>("[data-note-empty]");
const look = (el: HTMLElement) => {
  const { borderTopWidth, backgroundColor } = getComputedStyle(el);
  return { border: borderTopWidth, fill: backgroundColor };
};
const NO_BOX = { border: "0px", fill: "rgba(0, 0, 0, 0)" };
const height = (el: Element | null | undefined) => el?.getBoundingClientRect().height ?? NaN;
const editorFocused = () => !!document.activeElement?.classList.contains("ProseMirror");

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
/** The signed-in person's membership, as a role change would sync it. */
const me = (role: "caretaker" | "viewer") => fx.member({ id: "me-in-group", userId: TEST_USER.id, role });
const note = () => fx.note({ title: "Night shift", text: "Slept well", occurredAt: hoursAgo(3) });

// The title's pause, shortened: these tests wait it out and say nothing of its length.
beforeEach(() => shortHold(TITLE_COPY_PAUSE_MS));

const top = (el: Element | null | undefined) => el?.getBoundingClientRect().top ?? NaN;

describe("full screen", () => {
  test("the button opens the same editor full screen; typing there shows on return; Escape closes it, focus on the button", async () => {
    const entry = note();
    const device = await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    const inline = EDITOR();
    // The cursor at the end of the text, then out to the button.
    const text = await found(EDITOR);
    text.focus();
    // Set directly: on macOS Playwright's End scrolls the page and leaves the cursor at the start.
    const line = text.lastElementChild ?? text;
    document.getSelection()?.collapse(line, line.childNodes.length);

    await userEvent.click(await found(OPEN));
    await waitUntil(() => !!FULL()?.open, "the full-screen dialog");
    const dialog = await found(FULL);
    expect(dialog.getAttribute("aria-label")).toBe("Night shift");
    expect(dialog.contains(EDITOR())).toBe(true);
    // The same ProseMirror element, so the same editor and Yjs document.
    expect(EDITOR()).toBe(inline);
    expect(EDITOR()?.textContent).toBe("Slept well");
    expect(!!TOOLBAR() && dialog.contains(TOOLBAR())).toBe(true);
    expect(!!EXIT()).toBe(true);
    // The cursor is back where it was.
    await waitUntil(() => editorFocused(), "the editor's focus");

    await userEvent.keyboard(" through the night");
    await expect.poll(() => EDITOR()?.textContent).toBe("Slept well through the night");

    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !FULL()?.open, "the dialog closed");
    await waitUntil(() => document.activeElement === OPEN(), "focus on the button");
    expect(dialog.contains(EDITOR())).toBe(false);
    expect(EDITOR()?.textContent).toBe("Slept well through the night");
    // Written to the local database as usual.
    await expect
      .poll(async () => (await device.query("SELECT id FROM note_update")).length)
      .toBeGreaterThan(0);

    // The button inside closes it too.
    await userEvent.click(await found(OPEN));
    await userEvent.click(await found(EXIT));
    await waitUntil(() => !FULL()?.open, "the dialog closed by its button");
    await waitUntil(() => document.activeElement === OPEN(), "focus on the button again");
    expect(EDITOR()?.textContent).toBe("Slept well through the night");
  });

  test("closed or opened again within a frame, it stays as last asked, and the button keeps the focus", async () => {
    const entry = note();
    await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    // What a press leaves for the next frame (a focus, the dialog's close event) has then come.
    const framesLater = async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    };
    // Pressed from the page: a real click takes longer than a frame.
    (await found(OPEN)).click();
    (await found(EXIT)).click();
    await found(OPEN);
    await framesLater();
    expect(document.activeElement).toBe(OPEN());

    (await found(OPEN)).click();
    (await found(EXIT)).click();
    (await found(OPEN)).click();
    await framesLater();
    expect(FULL()?.open).toBe(true);
    expect(editorFocused()).toBe(true);
  });

  test("a long note opens full screen with the cursor's line in view", async () => {
    const text = Array.from({ length: 40 }, (_, i) => `Line ${i}`).join("\n");
    const entry = fx.note({ title: "Night shift", text, occurredAt: hoursAgo(3) });
    await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Line 39"), "the note's text");
    const last = () => EDITOR()?.lastElementChild;
    (await found(EDITOR)).focus();
    document.getSelection()?.collapse(await found(last), 1);
    // Typed there, so the editor knows where the cursor is.
    await userEvent.keyboard("!");
    await waitUntil(() => last()?.textContent === "Line 39!", "the cursor at the end");

    (await found(OPEN)).click();
    const dialog = await found(FULL);
    await waitUntil(() => {
      const line = last()!.getBoundingClientRect();
      return line.top > BAR()!.getBoundingClientRect().bottom && line.bottom <= dialog.clientHeight;
    }, "the cursor's line in view");
  });

  test("a viewer's empty note says so, with no text box or full-screen button, until text arrives", async () => {
    const entry = fx.note({ title: "Night shift", text: "", occurredAt: hoursAgo(3) });
    const device = await renderWithDevice({
      route: ROUTE,
      url: entryPath(entry.id),
      role: "viewer",
      fixtures: [SAM, entry],
    });
    await found(EMPTY);
    const editor = await found(EDITOR);
    expect(editor.checkVisibility()).toBe(false);
    expect(OPEN()).toBeNull();

    await device.sync(fx.document({ ownerId: entry.id, text: "Slept well" }));
    await waitUntil(() => EDITOR()?.checkVisibility() && !!OPEN(), "the text that arrived");
    expect(EDITOR()).toBe(editor);
    expect(editor.textContent).toBe("Slept well");
    expect(EMPTY()).toBeNull();
  });

  test("a writer made a viewer loses the box and, who can't edit, opens it full screen to read; a viewer made a writer gets the box back, in the same editor", async () => {
    const entry = note();
    const device = await renderWithDevice({
      route: ROUTE,
      url: entryPath(entry.id),
      role: null,
      fixtures: [SAM, entry, me("caretaker")],
    });
    await waitUntil(() => !!TOOLBAR() && !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    const editor = await found(EDITOR);
    const boxed = height(editor);
    expect(PLAIN()).toBeNull();

    await device.sync(me("viewer"));
    expect(look(await found(PLAIN))).toEqual(NO_BOX);
    await waitUntil(() => editor.getAttribute("contenteditable") === "false", "the editor turning read only");
    expect(height(editor)).toBeLessThan(boxed);
    expect(editor.getAttribute("contenteditable")).toBe("false");
    expect(!!TOOLBAR()).toBe(false);
    expect(look(await found(BAR))).toEqual(NO_BOX);
    // B-2088: on the page it reads as plain text, no taller than its one line.
    expect(height(EDITOR())).toBeCloseTo(height(EDITOR()?.firstElementChild), 0);

    await userEvent.click(await found(OPEN));
    await waitUntil(() => !!FULL()?.open, "the full-screen dialog");
    expect(FULL()?.contains(EDITOR())).toBe(true);
    expect(EDITOR()?.textContent).toBe("Slept well");
    expect(EDITOR()?.getAttribute("contenteditable")).toBe("false");
    expect(!!TOOLBAR()).toBe(false);
    // B-962: still the title and Exit in the bar.
    expect(BAR_TITLE()?.textContent).toBe("Night shift");
    expect(!!EXIT() && BAR()?.contains(EXIT())).toBe(true);
    expect(PLAIN()).toBeNull();

    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !FULL()?.open, "the dialog closed");
    await waitUntil(() => document.activeElement === OPEN(), "focus on the button");

    await device.sync(me("caretaker"));
    await waitUntil(() => !PLAIN() && !!TOOLBAR(), "the box again");
    expect(height(editor)).toBe(boxed);
    expect(EDITOR()).toBe(editor);
  });

  // B-962: full screen fills the screen; the title and avatars move into the note's bar.
  test("full screen: the bar holds the title, the avatars and Exit, with no heading row, on a phone the toolbar on its own row; on the page the bar has no title", async () => {
    const entry = note();
    const device = await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    // On the page: the toolbar and the button, no title (the page has its heading).
    expect(!!BAR() && !!TOOLBAR() && BAR()?.contains(TOOLBAR())).toBe(true);
    expect(BAR_TITLE()).toBeNull();
    // Sam is writing, from their device.
    await device.sync(
      fx.document({ ownerId: entry.id, text: "Slept well", editors: JSON.stringify({ [SAM.id]: at() }) }),
    );
    await device.settle();

    await userEvent.click(await found(OPEN));
    await waitUntil(() => !!FULL()?.open, "the full-screen dialog");
    const dialog = await found(FULL);
    expect(dialog.getAttribute("aria-label")).toBe("Night shift");
    const bar = await found(BAR);
    expect(dialog.contains(bar)).toBe(true);
    expect(BAR_TITLE()?.textContent).toBe("Night shift");
    await waitUntil(() => BAR_AVATARS().length === 1, "Sam's avatar in the bar");
    expect(BAR_AVATARS()[0]?.textContent).toBe("SO");
    expect(!!EXIT() && bar.contains(EXIT())).toBe(true);
    expect(!!TOOLBAR() && bar.contains(TOOLBAR())).toBe(true);
    // No separate heading row: the bar's is the dialog's only heading, and the frame is the dialog's only content.
    expect(dialog.querySelectorAll("h1, h2, h3").length).toBe(1);
    // Edge to edge: the bar spans the dialog's width.
    expect(bar.getBoundingClientRect().width).toBe(dialog.getBoundingClientRect().width);
    // On a phone the toolbar has its own row below the title; Exit stays in the title's.
    expect(top(TOOLBAR())).toBeGreaterThan(top(BAR_TITLE()) + 8);
    expect(Math.abs(top(EXIT()) - top(BAR_TITLE()))).toBeLessThan(24);
  });

  test("typing into an untitled note fills its title after a pause; full screen shows it", async () => {
    const entry = fx.note({ title: null, text: "", occurredAt: hoursAgo(3) });
    const device = await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await userEvent.click(await found(EDITOR));
    await userEvent.keyboard("Called the pharmacy{Enter}They said Friday");
    await waitUntil(() => TITLE()?.value === "Called the pharmacy", "the title taken from the text");
    await expect
      .poll(async () => (await device.query<{ title: string }>("SELECT title FROM timeline_entry"))[0]?.title)
      .toBe("Called the pharmacy");

    await userEvent.click(await found(OPEN));
    await waitUntil(() => !!FULL()?.open, "the full-screen dialog");
    expect(BAR_TITLE()?.textContent).toBe("Called the pharmacy");
  });

  test("an untitled note's copied title follows its text back to the text it opened with", async () => {
    const entry = fx.note({ title: null, text: "Slept well", occurredAt: hoursAgo(3) });
    const device = await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    const text = await found(EDITOR);
    text.focus();
    const line = text.lastElementChild ?? text;
    document.getSelection()?.collapse(line, line.childNodes.length);
    const stored = async () =>
      (await device.query<{ title: string | null }>("SELECT title FROM timeline_entry"))[0]?.title;

    await userEvent.keyboard("!");
    await expect.poll(stored).toBe("Slept well!");
    await userEvent.keyboard("{Backspace}");
    await expect.poll(() => EDITOR()?.textContent).toBe("Slept well");
    await expect.poll(stored).toBe("Slept well");
    await expect.poll(() => TITLE()?.value).toBe("Slept well");
  });

  test("an untitled note opened with text and left untouched keeps no title", async () => {
    const entry = fx.note({ title: null, text: "Slept well", occurredAt: hoursAgo(3) });
    const device = await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry] });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    await device.settle();
    // Leaving the page writes a waiting copy at once: there must be none.
    await device.screen.unmount();
    await device.settle();
    const [row] = await device.query<{ title: string | null }>("SELECT title FROM timeline_entry");
    expect(row?.title).toBeNull();
  });

  test("full screen on a wide screen: the toolbar in the title's row", async () => {
    const entry = note();
    await renderWithDevice({ route: ROUTE, url: entryPath(entry.id), fixtures: [SAM, entry], width: 1024 });
    await waitUntil(() => !!EDITOR()?.textContent?.includes("Slept well"), "the note's text");
    await userEvent.click(await found(OPEN));
    await waitUntil(() => !!FULL()?.open, "the full-screen dialog");
    await found(TOOLBAR);
    expect(top(TOOLBAR()) > top(BAR_TITLE()) + 8).toBe(false);
    // Exit stays in the title's row.
    expect(Math.abs(top(EXIT()) - top(BAR_TITLE()))).toBeLessThan(24);
  });
});
