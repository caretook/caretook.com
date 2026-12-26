import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page as screen, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { addUnsaved } from "../app-shell/unsaved";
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

/** Watches a database whose read rejects (twice). The result brings the page back and waits for the verdict. */
const watch = () => {
  const page = fakePage();
  const reload = vi.fn();
  const read = vi.fn(() => Promise.reject(new Error("closed")));
  stop = watchResume({ read, page, storage: sessionStorage, build: "web", reload });
  return async () => {
    page.show();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(reload.mock.calls.length > 0 || stuckDatabase.get() !== null).toBe(true));
    return reload;
  };
};
const resume = () => watch()();

const add = (html: string) => {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return host;
};

/** A form with no text: each choice starts off its first option, as React sets it from a value and from a default. */
function ChoicesForm() {
  const [kind, setKind] = useState("b");
  const [on, setOn] = useState(true);
  const options = ["a", "b"].map((value) => <option key={value}>{value}</option>);
  return (
    <form>
      <select aria-label="select" defaultValue="b">
        {options}
      </select>
      <select aria-label="controlled select" value={kind} onChange={(e) => setKind(e.target.value)}>
        {options}
      </select>
      <input type="checkbox" aria-label="tick" defaultChecked />
      <input type="checkbox" aria-label="controlled tick" checked={on} onChange={() => setOn(!on)} />
      {["a", "b"].map((value) => (
        <input
          key={value}
          type="radio"
          name="kind"
          aria-label={`radio ${value}`}
          checked={kind === value}
          onChange={() => setKind(value)}
        />
      ))}
      <input type="file" aria-label="file" />
    </form>
  );
}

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

  test("doesn't reload over something held off the screen, until it is let go", async () => {
    const drop = addUnsaved(() => true);
    expect(await resume()).not.toHaveBeenCalled();
    drop();
    stop?.();
    expect(await resume()).toHaveBeenCalledTimes(1);
  });

  test("reloads a page whose form's choices are as they started, and whose saved tick is outside a form", async () => {
    await render(<ChoicesForm />);
    add('<input type="checkbox" />').querySelector("input")?.click();
    const reload = await resume();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["select", () => userEvent.selectOptions(screen.getByLabelText("select", { exact: true }), "a")],
    ["tick", () => screen.getByLabelText("tick", { exact: true }).click()],
    ["radio", () => screen.getByLabelText("radio a").click()],
    ["file", () => screen.getByLabelText("file").upload(new File(["x"], "card.png"))],
  ])("doesn't reload a form with a changed %s", async (_name, change) => {
    await render(<ChoicesForm />);
    await change();
    const reload = await resume();
    expect(reload).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).not.toBeNull();
  });

  test("doesn't reload a form whose controlled select was changed since the watch began", async () => {
    const resumed = watch();
    await render(<ChoicesForm />);
    await userEvent.selectOptions(screen.getByLabelText("controlled select"), "a");
    expect(await resumed()).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).not.toBeNull();
  });

  test("reloads with an untouched form, though a select outside a form was changed", async () => {
    const resumed = watch();
    await render(<ChoicesForm />);
    add('<select aria-label="saved at once"><option>a</option><option>b</option></select>');
    await userEvent.selectOptions(screen.getByLabelText("saved at once"), "b");
    expect(await resumed()).toHaveBeenCalledTimes(1);
  });
});
