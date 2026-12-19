import type { DeviceRoute } from "../../../test/device";

import type { UsageEvent } from "@caretook/data/domain";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearUndo } from "~/lib/medications/passUndo";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { applyLanguage } from "~/lib/i18n/language";
import { forgetUsageQueue, startUsage, usageQueueKey } from "~/lib/usage-analytics/usage";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { getByCss } from "../../../test/locators";
import { PROBE } from "../../../test/probe";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";

// Jot's usage events, through the real box: what a save, a command, an
// editor opening and a line left unsaved record, from the sheet and from the
// timeline's own box. Only kinds, counts and buckets, never the line. The
// recorder is the real one, started for the test user and never sending
// (the device is offline): what it queued is what was tracked.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline },
  PROBE,
];

const jotButton = () => page.getByRole("button", { name: "Jot", exact: true });
const sheet = () => page.getByRole("dialog", { name: "Jot" });
const sheetOpen = () => !!document.querySelector("[role=dialog]");
const BOX = () => document.querySelector<HTMLTextAreaElement>("[data-quick-entry] textarea");
const CARDS = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const FIELD = () => getByCss("[data-quick-entry] textarea");
const SUBMIT_BUTTON = () => getByCss("[data-quick-entry] button[type=submit]");
const SUBMIT = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]");

/** Every Jot event queued, as [name, fields, groupId]. */
const tracked = () =>
  (JSON.parse(localStorage.getItem(usageQueueKey(TEST_USER.id)) ?? "[]") as UsageEvent[])
    .filter((event) => event.name.startsWith("jot."))
    .map((event) => [event.name, event.fields, event.groupId]);
const named = (name: string) => tracked().filter(([n]) => n === name);

/** The sheet open on a group page (or the timeline's own box, `inline`). */
const open = async ({ inline = false } = {}) => {
  const device = await renderWithDevice({
    route: ROUTES,
    url: inline ? TIMELINE_URL : PROVIDERS_URL,
    frame: !inline,
  });
  if (!inline) {
    await userEvent.click(jotButton());
    await expect.element(sheet()).toBeVisible();
  }
  await found(BOX);
  return device;
};

/** `line` typed, its cards reading as `kinds` (none for a plain box or a command). */
const type = async (line: string, kinds: readonly string[]) => {
  await userEvent.fill(FIELD(), line);
  await waitUntil(
    () =>
      CARDS()
        .map((c) => c.dataset.quickCard)
        .join() === kinds.join(),
    "the cards",
  );
};

/** The sheet opened again on the same page. */
const reopen = async () => {
  await userEvent.click(jotButton());
  await expect.element(sheet()).toBeVisible();
  await found(BOX);
};

const submit = async () => {
  await waitUntil(() => SUBMIT() && !SUBMIT()!.disabled, "Save");
  await userEvent.click(SUBMIT_BUTTON());
};

const escape = async () => {
  await userEvent.click(FIELD());
  await userEvent.keyboard("{Escape}");
  await waitUntil(() => !sheetOpen(), "the sheet to close");
};

/** No tracked event holds any of these typed words. */
const holdsNone = (...words: string[]) => {
  const all = JSON.stringify(tracked().map(([, fields]) => fields));
  for (const word of words) expect(all).not.toContain(word);
};

let stopUsage = () => {};
beforeEach(() => {
  stopUsage = startUsage(TEST_USER.id);
});

afterEach(() => {
  clearUndo();
  closeQuickEntry();
  stopUsage();
  forgetUsageQueue();
});

describe("Jot's usage events", () => {
  test("a parsed line of two kinds saves as one jot.saved with both kinds, and the close after it is no abandon", async () => {
    await open();
    await type("bp 120/80, t: call the pharmacy", ["vital", "todo"]);
    await submit();
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    expect(tracked()).toEqual([
      [
        "jot.saved",
        {
          mode: "parsed",
          parts: "two",
          kinds: ["vital", "todo"],
          kindChanged: false,
          noteFallback: false,
          seconds: expect.any(String) as string,
        },
        TEST_GROUP.id,
      ],
    ]);
    holdsNone("pharmacy", "bp");
  });

  test("two parts of one kind track that kind once; a card's kind changed by hand saves with kindChanged; a line read only as a note saves with noteFallback", async () => {
    await open();
    await type("bp 120/80, bp 118/76", ["vital", "vital"]);
    await submit();
    await expect
      .poll(() => named("jot.saved").map(([, fields]) => fields))
      .toEqual([expect.objectContaining({ parts: "two", kinds: ["vital"], kindChanged: false })]);
    await waitUntil(() => !sheetOpen(), "the sheet to close");

    await reopen();
    await type("bp 120/80, t: call the pharmacy", ["vital", "todo"]);
    const second = CARDS()[1]!;
    const other = [...second.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      /^Make it a/.test(b.textContent ?? ""),
    );
    if (!other) throw new Error("the todo card offers no other kind");
    await userEvent.click(other);
    await waitUntil(() => CARDS()[1]?.dataset.quickCard !== "todo", "the card's new kind");
    await submit();
    await expect
      .poll(() => named("jot.saved").map(([, fields]) => fields)[1])
      .toEqual(expect.objectContaining({ kindChanged: true }));
    await waitUntil(() => !sheetOpen(), "the sheet to close");

    await reopen();
    await type("the garden looked lovely", ["note"]);
    await submit();
    await expect
      .poll(() => named("jot.saved").map(([, fields]) => fields)[2])
      .toEqual(expect.objectContaining({ mode: "parsed", kinds: ["note"], noteFallback: true }));
    holdsNone("garden");
  });

  test("a save in the plain box is mode plain", async () => {
    await applyLanguage("es");
    await open();
    await type("fell at 3pm", []);
    await submit();
    await expect
      .poll(() => named("jot.saved").map(([, fields]) => fields))
      .toEqual([
        expect.objectContaining({ mode: "plain", parts: "one", kinds: ["note"], noteFallback: false }),
      ]);
  });

  test("a refused save tracks nothing; closing the sheet after it is one jot.abandoned", async () => {
    await open();
    await type("bp 120/80", ["vital"]);
    // The clock goes back: the card's time is now ahead, which the write refuses.
    vi.setSystemTime(Date.now() - 2 * 3_600_000);
    await submit();
    await waitUntil(() => CARDS()[0]?.querySelector("[data-quick-blocking]"), "why the card was refused");
    expect(tracked()).toEqual([]);

    await escape();
    await expect
      .poll(tracked)
      .toEqual([["jot.abandoned", { mode: "parsed", seconds: expect.any(String) as string }, TEST_GROUP.id]]);
    holdsNone("bp");
  });

  test("Jot closed while its save's write runs tracks only jot.saved once the write finishes", async () => {
    const device = await open();
    const { drizzle } = device.db;
    const real = drizzle.transaction.bind(drizzle);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const write = vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
      await held;
      return real(run, config);
    });
    await type("bp 120/80", ["vital"]);
    await submit();
    await waitUntil(() => write.mock.calls.length === 1, "the save's write");
    closeQuickEntry();
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    release();
    await expect.poll(() => named("jot.saved")).toHaveLength(1);
    expect(tracked().map(([name]) => name)).toEqual(["jot.saved"]);
  });

  test("a save whose write throws, then Jot closed with the line still typed, is one jot.abandoned", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => {
      unhandled.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener("unhandledrejection", onUnhandled);
    try {
      const device = await open();
      const failed = new Error("disk I/O error");
      vi.spyOn(device.db.drizzle, "transaction").mockRejectedValueOnce(failed);
      await type("bp 120/80", ["vital"]);
      await submit();
      // The error still goes where it went: unhandled, as before.
      await waitUntil(() => unhandled.length > 0, "the write to throw");
      expect(unhandled).toEqual([failed]);
      expect(tracked()).toEqual([]);

      await escape();
      await expect
        .poll(tracked)
        .toEqual([
          ["jot.abandoned", { mode: "parsed", seconds: expect.any(String) as string }, TEST_GROUP.id],
        ]);
    } finally {
      window.removeEventListener("unhandledrejection", onUnhandled);
    }
  });

  test("Jot closed while Edit's write for a note runs tracks only jot.editOpened once the write finishes", async () => {
    const device = await open();
    const { drizzle } = device.db;
    const real = drizzle.transaction.bind(drizzle);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const write = vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
      await held;
      return real(run, config);
    });
    await type("the garden looked lovely", ["note"]);
    await userEvent.click(sheet().getByRole("button", { name: 'Edit "the garden looked lovely"' }));
    await waitUntil(() => write.mock.calls.length === 1, "the note's write");
    closeQuickEntry();
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    release();
    await expect.poll(() => named("jot.editOpened")).toHaveLength(1);
    expect(tracked().map(([name]) => name)).toEqual(["jot.editOpened"]);
  });

  test("closing the sheet empty tracks nothing; a go-to line tracks jot.command and nothing else", async () => {
    await open();
    await escape();
    expect(tracked()).toEqual([]);
    await reopen();
    await type("go to medications", []);
    await waitUntil(() => document.querySelector("[data-quick-command]"), "the command card");
    await submit();
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    expect(tracked()).toEqual([["jot.command", { command: "page" }, TEST_GROUP.id]]);
  });

  test("opening a card's editor tracks jot.editOpened with its kind, and the close it brings is no abandon", async () => {
    await open();
    await type("bp 120/80", ["vital"]);
    await userEvent.click(sheet().getByRole("button", { name: 'Edit "bp 120/80"' }));
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    expect(tracked()).toEqual([["jot.editOpened", { kind: "vital" }, TEST_GROUP.id]]);
  });

  test("Edit on one of two parts, then Jot closed with the other still typed, is one jot.abandoned", async () => {
    await open();
    await type("bp 120/80, t: call the pharmacy", ["vital", "todo"]);
    await userEvent.click(sheet().getByRole("button", { name: 'Edit "bp 120/80"' }));
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    await expect.poll(tracked).toEqual([
      ["jot.editOpened", { kind: "vital" }, TEST_GROUP.id],
      ["jot.abandoned", { mode: "parsed", seconds: expect.any(String) as string }, TEST_GROUP.id],
    ]);
  });

  test("the timeline's box left with a line typed tracks one jot.abandoned", async () => {
    const device = await open({ inline: true });
    await type("bp 120/80", ["vital"]);
    await device.screen.unmount();
    expect(tracked()).toEqual([
      ["jot.abandoned", { mode: "parsed", seconds: expect.any(String) as string }, TEST_GROUP.id],
    ]);
  });

  test("the timeline's box left empty tracks nothing", async () => {
    const device = await open({ inline: true });
    await device.screen.unmount();
    expect(tracked()).toEqual([]);
  });
});
