import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { watchResume } from "./resumeCheck";
import { stuckDatabase } from "./stuckDatabase";

// The resume check with its real "anything open or typed" test, on a real page:
// a stuck database reloads an idle page, and tells the notice on a busy one.

/** A page whose visibility the test flips, firing `visibilitychange`. */
function fakePage() {
  const state: { visibilityState: DocumentVisibilityState } = { visibilityState: "hidden" };
  const page = Object.assign(new EventTarget(), state);
  return Object.assign(page, {
    show: () => {
      page.visibilityState = "visible";
      page.dispatchEvent(new Event("visibilitychange"));
    },
  });
}

let stop: (() => void) | undefined;

beforeEach(() => {
  // The check logs why it found the database stuck.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  stop?.();
  stop = undefined;
  stuckDatabase.set(null);
  sessionStorage.clear();
  document.body.replaceChildren();
});

/** Watches a database whose read rejects (twice), brings the page back and waits for the verdict. */
async function resume() {
  const page = fakePage();
  const reload = vi.fn();
  const read = vi.fn(() => Promise.reject(new Error("closed")));
  stop = watchResume({ read, page, storage: sessionStorage, build: "web", reload });
  page.show();
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(reload.mock.calls.length > 0 || stuckDatabase.get() !== null).toBe(true));
  return reload;
}

const add = (html: string) => {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return host;
};

describe("watchResume on a page", () => {
  test("reloads a page with an empty, unfocused field", async () => {
    add('<input type="text" value="" />');
    const reload = await resume();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(stuckDatabase.get()).toBeNull();
  });

  test.each([
    ["text in a field", () => add('<input type="text" value="Dr. Fern" />')],
    ["text in a contenteditable", () => add('<div contenteditable="true">Slept well</div>')],
    [
      "a focused field",
      () => {
        add('<input type="text" value="" />').querySelector("input")?.focus();
      },
    ],
    ["an open dialog", () => add("<dialog open>Sure?</dialog>")],
  ])("sets the notice's store and doesn't reload with %s", async (_name, setUp) => {
    setUp();
    const reload = await resume();
    expect(reload).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).not.toBeNull();
  });
});
