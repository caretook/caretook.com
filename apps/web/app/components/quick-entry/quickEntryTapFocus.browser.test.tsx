import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { renderWithDevice } from "../../../test/device";
import { waitUntil } from "../../../test/found";
import { TEST_GROUP } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import * as timeline from "../../routes/app/groups/timeline/route";
import { JOT } from "./quickEntryCopy";

// Every opener focuses the box inside its own click handler, so a phone
// raises its keyboard (iOS does only for a focus in the tap's handler): the
// box is the active element as the click returns, before any frame or
// microtask. The keys open it focused too.

const G = `/app/groups/${TEST_GROUP.id}`;

const jot = () => page.getByRole("button", { name: JOT, exact: true });
const addEntry = () => page.getByRole("button", { name: "Add an entry" });
const boxEl = () => document.querySelector<HTMLTextAreaElement>("[role=dialog] [data-quick-entry] textarea");
const boxFocused = () => !!boxEl() && document.activeElement === boxEl();

/** Click `el` and report, still inside the click's dispatch, whether the box has focus. */
const focusedByClick = (el: Element) => {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  return boxFocused();
};

type Idle = (run: () => void, options?: IdleRequestOptions) => number;
const idleWindow = window as unknown as { requestIdleCallback: Idle };
const pageIdle = idleWindow.requestIdleCallback;
beforeEach(() => {
  idleWindow.requestIdleCallback = pageIdle;
});
afterEach(() => {
  idleWindow.requestIdleCallback = pageIdle;
  closeQuickEntry();
});

const open = (url: string, width: number) => renderWithDevice({ route: PROBE, url, frame: true, width });

describe("opening Jot focuses its box in the tap", () => {
  test("the tab bar's Jot, at 420", async () => {
    await open(`${G}/providers`, 420);
    await expect.element(jot()).toBeVisible();
    expect(focusedByClick(jot().element())).toBe(true);
  });

  test("the corner's Jot, at 1280", async () => {
    await open(`${G}/providers`, 1280);
    await expect.element(jot()).toBeVisible();
    expect(focusedByClick(jot().element())).toBe(true);
  });

  test("a cold open, on a page never idle and with no press first", async () => {
    idleWindow.requestIdleCallback = () => 0;
    await open(`${G}/providers`, 420);
    await expect.element(jot()).toBeVisible();
    expect(boxEl()).toBeNull();
    expect(focusedByClick(jot().element())).toBe(true);
  });

  test("the empty timeline's Add an entry", async () => {
    await renderWithDevice({
      route: { path: "/app/groups/:groupId/timeline", module: timeline },
      url: `${G}/timeline`,
      fixtures: [],
    });
    await expect.element(addEntry()).toBeVisible();
    // A kit button: React Aria's press runs in the click's own handler.
    expect(focusedByClick(addEntry().element())).toBe(true);
  });

  test("the keys still open it with the box focused", async () => {
    await open(`${G}/providers`, 1280);
    await expect.element(jot()).toBeVisible();
    await userEvent.keyboard("/");
    await waitUntil(boxFocused, "the box to have focus after /");
    closeQuickEntry();
    await waitUntil(() => !boxEl(), "the sheet to close");
    await userEvent.keyboard("{Control>}k{/Control}");
    await waitUntil(boxFocused, "the box to have focus after Ctrl+K");
  });
});
