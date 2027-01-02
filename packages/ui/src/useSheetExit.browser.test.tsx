import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found, waitUntil } from "../test/found";
import { Sheet } from "./index";
import { exitMs, STILL_HERE_MS } from "./useSheetExit";

// A link followed while a route sheet's exit plays (`useSheetExit`): the first
// sheet's close runs before the link opens, so the second sheet is a sheet of
// its own (Escape and Close reach it) and closing it lands on the list, with
// no closed first sheet left in history. The same holds for a link followed at
// the exit's very end: just before it (held, the hold not yet rendered) and
// just after it (the close sent, its navigation still under way). A sheet may
// close with a plain new page (`navigate("/")`) or by going back: its own
// close is never held as if it were the link.

type CloseBy = "a new page" | "going back" | "refusing";

const NOTES = [
  { path: "/first", title: "First note" },
  { path: "/second", title: "Second note" },
] as const;

/** A list with two links, each opening a route sheet of its own that closes as `closeBy` says. */
function ListHarness({ closeBy }: { closeBy: CloseBy }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onOpenChange = (open: boolean) => {
    if (open || closeBy === "refusing") return;
    void (closeBy === "a new page" ? navigate("/") : navigate(-1));
  };
  return (
    <>
      <ul>
        {NOTES.map(({ path, title }) => (
          <li key={path}>
            <Link to={path}>{title}</Link>
          </li>
        ))}
      </ul>
      {NOTES.map(
        ({ path, title }) =>
          pathname === path && (
            <Sheet key={path} isOpen onOpenChange={onOpenChange} title={title}>
              <button type="button" data-back onClick={() => void navigate(-1)}>
                Back
              </button>
            </Sheet>
          ),
      )}
    </>
  );
}

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const CLOSING = () => document.querySelector("[data-sheet][data-closing]");
const PANEL = () => document.querySelector('[data-sheet="panel"]');
const linkTo = (path: string) => document.querySelector<HTMLAnchorElement>(`a[href="${path}"]`);
const tapSecond = () => linkTo("/second")!.click();

/** Escape on the focused sheet, dispatched in place: the exit starts before the next line runs. */
const escapeNow = () =>
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

/** The sheet titled `title`, open and taking input. */
const sheetFor = (title: string) =>
  waitUntil(() => SHEET()?.textContent?.includes(title) && !CLOSING(), `${title}'s sheet, open`);

/** The list with the first note's sheet open. */
const openFirst = async (closeBy: CloseBy) => {
  const device = await renderInRouter(<ListHarness closeBy={closeBy} />);
  (await found(() => linkTo("/first"))).click();
  await sheetFor("First note");
  return device;
};

/** The second sheet open over the list; closed by `how`, it leaves the list, not the first sheet. */
const closesOntoList = async (device: Awaited<ReturnType<typeof openFirst>>, how: string) => {
  await expect.element(page.getByRole("dialog", { name: "Second note" })).toBeVisible();
  await sheetFor("Second note");
  expect(device.location()).toBe("/second");
  if (how === "Escape") await userEvent.keyboard("{Escape}");
  else await userEvent.click(page.getByRole("button", { name: "Close" }));
  await expect.poll(SHEET).toBeNull();
  expect(device.location()).toBe("/");
};

/** Runs `inside` in the same task as the exit's timer, just before or after its callback. */
const atExitEnd = async (when: "before" | "after", inside: () => void) => {
  const realTimeout = window.setTimeout.bind(window);
  let ran = false;
  const timers = vi.spyOn(window, "setTimeout").mockImplementation(((
    callback: (...args: unknown[]) => void,
    ms?: number,
    ...args: unknown[]
  ) => {
    const isExit = CLOSING() !== null && ms === exitMs(PANEL());
    return realTimeout(() => {
      const atEnd = isExit && !ran;
      ran ||= atEnd;
      if (atEnd && when === "before") inside();
      callback(...args);
      if (atEnd && when === "after") inside();
    }, ms);
  }) as typeof window.setTimeout);
  try {
    escapeNow();
    await waitUntil(() => ran, "the exit's end");
  } finally {
    timers.mockRestore();
  }
};

describe.each(["a new page", "going back"] as const)("sheets that close by %s", (closeBy) => {
  test.each(["Escape", "Close"])(
    "Escape on the first sheet, then the second link during the exit: the second sheet closes with %s, onto the list",
    async (how) => {
      const device = await openFirst(closeBy);
      escapeNow();
      tapSecond();
      await closesOntoList(device, how);
    },
  );

  describe.each(["before", "after"] as const)("the second link just %s the exit's end", (when) => {
    test.each(["Escape", "Close"])(
      "the second sheet opens, and closes with %s, onto the list",
      async (how) => {
        const device = await openFirst(closeBy);
        await atExitEnd(when, tapSecond);
        await closesOntoList(device, how);
      },
    );
  });

  test("from the second sheet, Back goes to the list, never to the first sheet", async () => {
    const device = await openFirst(closeBy);
    escapeNow();
    tapSecond();
    await expect.element(page.getByRole("dialog", { name: "Second note" })).toBeVisible();
    await sheetFor("Second note");
    (await found(() => document.querySelector<HTMLElement>("[data-back]"))).click();
    await expect.poll(device.location).toBe("/");
    await expect.poll(SHEET).toBeNull();
  });
});

test("with no link followed, a sheet that closes by a new page leaves without waiting for a kept-open sheet", async () => {
  const device = await openFirst("a new page");
  // `STILL_HERE_MS`'s timer never fires here: a close held as if it were a link would only go on it.
  const realTimeout = window.setTimeout.bind(window);
  const timers = vi
    .spyOn(window, "setTimeout")
    .mockImplementation(((callback: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) =>
      ms === STILL_HERE_MS
        ? realTimeout(() => {}, ms)
        : realTimeout(callback, ms, ...args)) as typeof window.setTimeout);
  try {
    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe("/");
    await expect.poll(SHEET).toBeNull();
  } finally {
    timers.mockRestore();
  }
});

test("a caller that refuses to close: the link followed during the exit still opens", async () => {
  const device = await openFirst("refusing");
  escapeNow();
  tapSecond();
  await expect.poll(device.location).toBe("/second");
  await expect.element(page.getByRole("dialog", { name: "Second note" })).toBeVisible();
});

/** A sheet with a draft in it, whose caller keeps it open through the first close, as while it saves. */
function RefusedOnce({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const refused = useRef(false);
  return (
    <Sheet
      isOpen={open}
      title="Visit note"
      onOpenChange={(next) => {
        onClose();
        if (refused.current) setOpen(next);
        refused.current = true;
      }}
    >
      <p data-sheet-unsaved="">Ask about the new dose</p>
    </Sheet>
  );
}

describe.each(["reduce", "no-preference"])("with prefers-reduced-motion: %s", (value) => {
  const emulate = (features: object[]) =>
    (cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> }).send(
      "Emulation.setEmulatedMedia",
      { features },
    );

  test("a Discard the caller refused is forgotten: the next Close asks again", async () => {
    await emulate([{ name: "prefers-reduced-motion", value }]);
    onTestFinished(async () => void (await emulate([])));
    const onClose = vi.fn();
    await renderInRouter(<RefusedOnce onClose={onClose} />);
    const question = page.getByRole("dialog", { name: "Discard changes?" });
    const close = async () => userEvent.click(page.getByRole("button", { name: "Close" }));
    // The time a sheet still here is given to go, seen to end.
    const realTimeout = window.setTimeout.bind(window);
    let stayed = false;
    const timers = vi.spyOn(window, "setTimeout").mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) =>
      realTimeout(() => {
        callback(...args);
        stayed ||= ms === STILL_HERE_MS && onClose.mock.calls.length > 0;
      }, ms)) as typeof window.setTimeout);
    onTestFinished(() => timers.mockRestore());
    await close();
    await userEvent.click(question.getByRole("button", { name: "Discard" }));
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
    await waitUntil(() => stayed, "the sheet found still here");
    await expect.poll(CLOSING).toBeNull();
    await close();
    await expect.element(question).toBeVisible();
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(question.getByRole("button", { name: "Discard" }));
    await expect.poll(SHEET).toBeNull();
  });
});
