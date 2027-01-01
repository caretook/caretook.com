import type { UsageEvent } from "@caretook/data/domain";

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { secondsBucket } from "@caretook/data/domain";
import { jot } from "@caretook/data/i18n";
import { anyUnsaved } from "~/lib/app-shell/unsaved";
import { forgetAdded } from "~/lib/auth/onForget";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { textOf } from "~/lib/i18n/text";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { forgetUsageQueue, startUsage, usageQueueKey } from "~/lib/usage-analytics/usage";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { holdTimers } from "../../../test/holdTimers";
import { pasteText } from "../../../test/pasteText";
import { PROBE } from "../../../test/probe";
import { dropOpeningLines } from "./openingLine";
import { JOT } from "./quickEntryCopy";
import { boxChunk } from "./useQuickEntryPart";

// Jot tapped before its box has loaded (`useQuickEntryPart`): the window and a field are there on the tap, and
// what is typed meanwhile is the box's. The box's chunk is held here until a test lets it come.

const load = boxChunk.load;
let stopUsage = () => {};
let asks: { come: () => void; fail: () => void }[] = [];
beforeEach(() => {
  asks = [];
  stopUsage = startUsage(TEST_USER.id);
  // A box that can't load is logged.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  boxChunk.loaded = null;
  boxChunk.load = () =>
    new Promise<void>((resolve, reject) =>
      asks.push({ come: resolve, fail: () => reject(new Error("no chunk")) }),
    ).then(load);
});
afterEach(() => {
  boxChunk.load = load;
  closeQuickEntry();
  dropWaitingScans();
  dropOpeningLines();
  document.documentElement.style.removeProperty("--motion-exit");
  stopUsage();
  forgetUsageQueue();
  vi.restoreAllMocks();
});

/** Its name says too when something waits in Jot. */
const jotButton = () => page.getByRole("button", { name: new RegExp(`^${JOT}(,|$)`) });
const sheet = () => page.getByRole("dialog", { name: JOT });
const field = () => sheet().getByRole("textbox", { name: "What happened?" });
/** The box itself, not the field that stands in for it. */
const boxIsHere = () => !!document.querySelector("[role=dialog] section[data-quick-entry]");
const cardKinds = () =>
  [...document.querySelectorAll<HTMLElement>("[role=dialog] [data-quick-card]")].map(
    (c) => c.dataset.quickCard,
  );

const tracked = (name: UsageEvent["name"]) =>
  (JSON.parse(localStorage.getItem(usageQueueKey(TEST_USER.id)) ?? "[]") as UsageEvent[]).filter(
    (event) => event.name === name,
  );
const abandons = () => tracked("jot.abandoned").length;

const openPage = async () => {
  const device = await renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/contacts`,
    frame: true,
  });
  await expect.element(jotButton()).toBeVisible();
  return device;
};
/** The tap, then React's flush of it (a microtask), with no frame run yet. */
const tapJot = async () => {
  jotButton()
    .element()
    .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await Promise.resolve();
};

test("a box that can't load says so, keeps what was typed and is asked for again", async () => {
  await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  await expect.poll(() => asks.length).toBe(1);
  asks[0]!.fail();
  const why = sheet().getByText(textOf(jot)("box.failed"));
  await expect.element(why).toBeVisible();
  await expect.element(field()).toHaveValue("bp 120/80");

  await userEvent.click(sheet().getByRole("button", { name: "Try again" }));
  await expect.poll(() => asks.length).toBe(2);
  await expect.element(why).not.toBeInTheDocument();
  asks[1]!.come();
  await expect.poll(boxIsHere).toBe(true);
  await expect.element(field()).toHaveValue("bp 120/80");
  await expect.poll(cardKinds).toEqual(["vital"]);
});

test("the field is there and focused on the tap; the box takes over its line, its focus and its cursor", async () => {
  await openPage();
  await tapJot();
  expect(document.activeElement).toBe(field().element());
  expect(boxIsHere()).toBe(false);
  await userEvent.keyboard("bp 1280{ArrowLeft}{ArrowLeft}");

  asks[0]!.come();
  await expect.poll(boxIsHere).toBe(true);
  expect(document.activeElement).toBe(field().element());
  await userEvent.keyboard("0/");
  await expect.element(field()).toHaveValue("bp 120/80");
  await expect.poll(cardKinds).toEqual(["vital"]);

  // The next open is a new line.
  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  await tapJot();
  expect(boxIsHere()).toBe(true);
  await expect.element(field()).toHaveValue("");
});

const LIST = "Lisinopril 10 mg daily\nMetformin 500 mg twice a day";
const pasteList = () => pasteText(LIST, field().element());

test("a list pasted before the box fails goes back in the field, and stays there as Jot closes", async () => {
  await openPage();
  await tapJot();
  await pasteList();
  await expect.element(field()).toHaveValue("");
  asks[0]!.fail();
  await expect.element(field()).toHaveValue(LIST);

  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  // The page waits for a reload, which would lose it.
  expect(window.reloadOnReturn).toBe(1);
  expect(anyUnsaved()).toBe(true);

  // Closed again while the box is still being asked for.
  await tapJot();
  await expect.element(field()).toHaveValue(LIST);
  await expect.poll(() => asks.length).toBe(2);
  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(anyUnsaved()).toBe(true);

  // Another part of the frame waits for a reload too: the box, once here, leaves it that.
  window.reloadOnReturn = (window.reloadOnReturn ?? 0) + 1;
  await tapJot();
  asks[1]!.come();
  await expect.poll(boxIsHere).toBe(true);
  await expect.element(field()).toHaveValue(LIST);
  expect(window.reloadOnReturn).toBe(1);
  window.reloadOnReturn = 0;

  // The box had it: the next open is a new line.
  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(anyUnsaved()).toBe(false);
  await tapJot();
  await expect.element(field()).toHaveValue("");
});

test("a list pasted once the box has failed is the field's own text", async () => {
  await openPage();
  await tapJot();
  asks[0]!.fail();
  await expect.element(sheet().getByText(textOf(jot)("box.failed"))).toBeVisible();
  field().element().focus();
  const pasted = new ClipboardEvent("paste", {
    bubbles: true,
    cancelable: true,
    clipboardData: new DataTransfer(),
  });
  pasted.clipboardData!.setData("text/plain", LIST);
  // Not taken from the browser, which puts it in the field.
  expect(field().element().dispatchEvent(pasted)).toBe(true);
});

test("a list pasted before Jot closes, whose box then fails, holds off a reload and is there at the next open", async () => {
  await openPage();
  await tapJot();
  await pasteList();
  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  asks[0]!.fail();
  await expect.poll(() => vi.mocked(console.error).mock.calls.length).toBe(1);
  expect(window.reloadOnReturn).toBe(1);
  expect(anyUnsaved()).toBe(true);

  await tapJot();
  await expect.poll(() => asks.length).toBe(2);
  asks[1]!.fail();
  await expect.element(field()).toHaveValue(LIST);
});

test("a line whose box comes while Jot is fading out is there at the next open", async () => {
  await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  // The fade is held until the box is here.
  const FADE = 1500;
  const panel = field().element().closest<HTMLElement>("[role=dialog]")!;
  document.documentElement.style.setProperty("--motion-exit", `${FADE}ms`);
  const fade = holdTimers(FADE);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => !!panel.closest("[data-closing]")).toBe(true);
  asks[0]!.come();
  await expect.poll(boxIsHere).toBe(true);
  expect(panel.closest("[data-closing]")).not.toBeNull();
  // Both ends of it: the sheet's own timer, and the transitions React Aria waits for.
  fade.run();
  document.getAnimations().forEach((one) => one.finish());
  await expect.element(sheet()).not.toBeInTheDocument();
  document.documentElement.style.removeProperty("--motion-exit");
  await expect.poll(abandons).toBe(1);

  await tapJot();
  await expect.element(field()).toHaveValue("bp 120/80");
});

test("a line kept over a close is the box's at the next open: closed again, it doesn't come back", async () => {
  await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet()).not.toBeInTheDocument();
  asks[0]!.come();
  await expect.poll(() => !!boxChunk.loaded).toBe(true);

  await tapJot();
  await expect.poll(boxIsHere).toBe(true);
  await expect.element(field()).toHaveValue("bp 120/80");
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet()).not.toBeInTheDocument();
  await tapJot();
  await expect.element(field()).toHaveValue("");
});

test("a line closed before its box is here is abandoned once, also when the box has had it since", async () => {
  await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  expect(abandons()).toBe(0);
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet()).not.toBeInTheDocument();
  await expect.poll(abandons).toBe(1);

  // Opened and closed again with nothing more typed.
  asks[0]!.come();
  await tapJot();
  await expect.poll(boxIsHere).toBe(true);
  await expect.element(field()).toHaveValue("bp 120/80");
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(abandons()).toBe(1);
});

test("a line kept over a close, then saved as it is, took from its first typing to the save", async () => {
  const typedAt = new Date("2026-01-05T15:00:00Z").getTime();
  const clock = vi.spyOn(Date, "now").mockReturnValue(typedAt);
  await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  // A time counted from the close (50 s) or from the reopening (0 s) is another bucket than this one's 70 s.
  clock.mockReturnValue(typedAt + 20_000);
  await userEvent.keyboard("{Escape}");
  await expect.element(sheet()).not.toBeInTheDocument();
  await expect.poll(abandons).toBe(1);

  asks[0]!.come();
  clock.mockReturnValue(typedAt + 70_000);
  await tapJot();
  await expect.poll(cardKinds).toEqual(["vital"]);
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => tracked("jot.saved").map(({ fields }) => fields))
    .toEqual([expect.objectContaining({ seconds: secondsBucket(70_000) })]);
  // Saved, it isn't left again.
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(abandons()).toBe(1);
});

test("a line in Jot, still open as its page goes, is abandoned then", async () => {
  const { screen } = await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  await screen.unmount();
  expect(abandons()).toBe(1);
});

test("a list whose box failed is still there after the group's layout has gone and come back", async () => {
  const { screen } = await openPage();
  await tapJot();
  await pasteList();
  asks[0]!.fail();
  await expect.element(field()).toHaveValue(LIST);
  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  await screen.unmount();
  expect(anyUnsaved()).toBe(true);

  await openPage();
  await tapJot();
  await expect.element(field()).toHaveValue(LIST);
});

test("Jot opened again while it is fading out is a new line, with the focus", async () => {
  await openPage();
  await tapJot();
  asks[0]!.come();
  await expect.poll(boxIsHere).toBe(true);
  await userEvent.type(field(), "bp 120/80");
  const panel = field().element().closest<HTMLElement>("[role=dialog]")!;
  document.documentElement.style.setProperty("--motion-exit", "1500ms");
  // As Done does: closed at once, the window fading after.
  closeQuickEntry();
  await Promise.resolve();
  await tapJot();
  // The same window: it never left.
  expect(panel.isConnected).toBe(true);
  await expect.element(field()).toHaveValue("");
  expect(document.activeElement).toBe(field().element());
  await expect.poll(abandons).toBe(1);
});

test("signing out drops a line the box never had, also as the sheet closes after", async () => {
  await openPage();
  await tapJot();
  await userEvent.type(field(), "bp 120/80");
  forgetAdded();
  await expect.element(field()).toHaveValue("");
  closeQuickEntry();
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(anyUnsaved()).toBe(false);
});
