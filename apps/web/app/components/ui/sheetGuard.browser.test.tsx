import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { found } from "../../../test/found";
import { pickTime } from "../../../test/timeSelect";
import { DateTimeField } from "./date";
import { ChoiceDialog, ConfirmDialog, Sheet, TimeSelect } from "./index";
import { OWN_CHANGE_MS } from "@caretook/ui";

// A sheet that edits data asks before it throws changes away (B-316): any way
// out but a save or the form's own Cancel, once the form differs from its start.

const overlay = () => document.querySelector<HTMLElement>('[data-sheet="overlay"]');
const panel = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const nameField = () => page.getByRole("textbox", { name: "Name" });
const asked = () => document.querySelector("dialog[open]") !== null;
const keep = () => userEvent.click(page.getByRole("button", { name: "Keep editing" }));
const discard = () => userEvent.click(page.getByRole("button", { name: "Discard" }));

/** How Save ends: leaves, closes the way a saved sheet does (Back), or is refused (once). */
type SaveEnd = "leave" | "back" | "refuse" | "refuseField" | "refuseOnce";

function Harness({ saveEnd = "leave" }: { saveEnd?: SaveEnd }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [refused, setRefused] = useState(false);
  // What a sync would do: a new value arriving with no one touching the form.
  const [synced, setSynced] = useState("Fictional start");
  const [deleting, setDeleting] = useState(false);
  const [scoping, setScoping] = useState(false);
  return (
    <>
      <Link to="/sheet">Open the sheet</Link>
      <p data-where>{pathname}</p>
      <button type="button" hidden data-back onClick={() => void navigate(-1)} />
      <button type="button" hidden data-sync onClick={() => setSynced("From another device")} />
      {pathname === "/sheet" && (
        <Sheet guardChanges isOpen onOpenChange={(open) => !open && void navigate("/")} title="Edit">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                saveEnd === "refuse" ||
                saveEnd === "refuseField" ||
                (saveEnd === "refuseOnce" && !refused)
              ) {
                // After the submit, as a save's result arrives.
                setTimeout(() => setRefused(true));
                return;
              }
              if (saveEnd === "leave") void navigate("/");
              else void navigate(-1);
            }}
          >
            <label>
              Name{" "}
              <input
                name="name"
                defaultValue="Fictional name"
                aria-invalid={saveEnd === "refuseField" && refused ? true : undefined}
              />
            </label>
            {refused && saveEnd !== "refuseField" && <p role="alert">Couldn't save that.</p>}
            <input type="hidden" name="synced" value={synced} />
            <TimeSelect name="at" label="Time" defaultValue="09:00" />
            <button type="button" data-form-cancel="" onClick={() => void navigate("/")}>
              Cancel
            </button>
            <button type="submit">Save</button>
            <button type="button" onClick={() => setScoping(true)}>
              Save series
            </button>
            <button type="button" onClick={() => setDeleting(true)}>
              Delete
            </button>
          </form>
          <ChoiceDialog
            open={scoping}
            title="Which visits?"
            message="Choose the visits to change."
            cancelLabel="Not now"
            choices={[{ id: "all", label: "All visits", tone: "primary" }]}
            onChoose={() => {
              setScoping(false);
              void navigate("/");
            }}
            onClose={() => setScoping(false)}
          />
          <ConfirmDialog
            open={deleting}
            title="Delete this?"
            confirmLabel="Yes, delete"
            onConfirm={() => {
              setDeleting(false);
              void navigate("/");
            }}
            onClose={() => setDeleting(false)}
          />
        </Sheet>
      )}
    </>
  );
}

const pressBack = () => document.querySelector<HTMLElement>("[data-back]")?.click();

async function openSheet(saveEnd?: SaveEnd) {
  const view = await renderInRouter(<Harness saveEnd={saveEnd} />, { width: 800 });
  const opener = view.screen.getByRole("link", { name: "Open the sheet" });
  await userEvent.click(opener);
  await expect.element(page.getByRole("dialog", { name: "Edit" })).toBeVisible();
  await expect.poll(() => getComputedStyle(overlay()!).opacity).toBe("1");
  return { ...view, opener };
}

const WAYS = [
  { way: "Close", act: () => userEvent.click(page.getByRole("button", { name: "Close" })) },
  { way: "Escape", act: () => userEvent.keyboard("{Escape}") },
  {
    way: "a tap outside",
    act: async () =>
      userEvent.click(page.elementLocator(await found(() => overlay())), { position: { x: 4, y: 4 } }),
  },
  { way: "Back", act: () => Promise.resolve(pressBack()) },
] as const;

// Close and a tap outside on an unchanged sheet: primitives.browser.test.tsx and sheetExit.browser.test.tsx.
test("an unchanged form closes without asking, by Escape or Back; a changed one asks, by Close, Escape, a tap outside or Back; Keep editing keeps the values, Discard closes", async () => {
  const { location, screen } = await openSheet();
  for (const { act } of WAYS.filter(({ way }) => way === "Escape" || way === "Back")) {
    await act();
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Open the sheet" }));
    await expect.element(page.getByRole("dialog", { name: "Edit" })).toBeVisible();
    await expect.poll(() => getComputedStyle(overlay()!).opacity).toBe("1");
  }
  await userEvent.fill(nameField(), "Changed");
  for (const { way, act } of WAYS) {
    await act();
    await expect.poll(asked, { message: way }).toBe(true);
    await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
    expect(location()).toBe("/sheet");

    await keep();
    await expect.poll(asked).toBe(false);
    await expect.element(nameField()).toHaveValue("Changed");
    expect(location()).toBe("/sheet");
  }
  // Discard after Back is the stacked sheets' below.
  await userEvent.keyboard("{Escape}");
  await expect.poll(asked).toBe(true);
  await discard();
  await expect.poll(location).toBe("/");
  await expect.poll(overlay).toBeNull();
});

describe("a date field that remounts (B-3010)", () => {
  const START = "2027-06-09T17:00:00.000Z";
  const LATER = "2027-06-10T18:30:00.000Z";

  /** Two date fields; a press remounts the first, at a later value or at its start. */
  function Dates({ named }: { named: boolean }) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const [first, setFirst] = useState({ at: START, version: 0 });
    const remountAt = (at: string) => setFirst(({ version }) => ({ at, version: version + 1 }));
    return (
      <>
        <Link to="/sheet">Open the sheet</Link>
        {pathname === "/sheet" && (
          <Sheet guardChanges isOpen onOpenChange={(open) => !open && void navigate("/")} title="Edit">
            <DateTimeField
              key={first.version}
              label="Starts"
              name={named ? "starts" : undefined}
              defaultValue={first.at}
            />
            <DateTimeField label="Ends" name={named ? "ends" : undefined} defaultValue={START} />
            <button type="button" onClick={() => remountAt(LATER)}>
              Later
            </button>
            <button type="button" onClick={() => remountAt(START)}>
              As it was
            </button>
          </Sheet>
        )}
      </>
    );
  }

  const part = (field: number, type: string) =>
    found(() => panel()?.querySelectorAll<HTMLElement>(`[data-type="${type}"]`)[field]);
  const press = (name: string) => userEvent.click(page.getByRole("button", { name }));

  const openDates = async (named: boolean) => {
    const view = await renderInRouter(<Dates named={named} />, { width: 800 });
    await userEvent.click(view.screen.getByRole("link", { name: "Open the sheet" }));
    await part(1, "minute");
    return view;
  };

  test.each([
    { named: true, fields: "named" },
    { named: false, fields: "unnamed" },
  ])("$fields: at a different value it asks; back at its start it closes", async ({ named }) => {
    const { location } = await openDates(named);
    const before = await part(0, "day");
    await press("Later");
    await expect.poll(async () => (await part(0, "day")).textContent).not.toBe(before.textContent);
    expect(before.isConnected).toBe(false);
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(true);
    await keep();
    await expect.poll(asked).toBe(false);

    await press("As it was");
    await expect.poll(async () => (await part(0, "day")).textContent).toBe(before.textContent);
    await userEvent.keyboard("{Escape}");
    await expect.poll(location).toBe("/");
    expect(asked()).toBe(false);
  });

  test.each([
    { how: "typed over in the first", field: 0, keys: "45" },
    { how: "cleared in the first", field: 0, keys: "{Backspace}{Backspace}" },
    { how: "typed over in the second alone", field: 1, keys: "45" },
  ])("a part $how asks, after a remount too", async ({ field, keys }) => {
    const { location } = await openDates(false);
    await press("As it was");
    const minute = await part(field, "minute");
    const before = minute.textContent;
    minute.focus();
    await userEvent.keyboard(keys);
    await expect.poll(() => minute.textContent).not.toBe(before);
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(true);
    expect(location()).toBe("/sheet");
  });
});

describe("what counts as a change, and leaving on purpose", () => {
  test("typing a value back to its start is no change; a value a sync put there before the first touch is no change; saving a changed form closes without asking; so does a confirmed delete (Escape closes only its confirm), a choice that saves and the form's own Cancel", async () => {
    const { location, screen } = await openSheet();
    const reopen = async () => {
      await userEvent.click(screen.getByRole("link", { name: "Open the sheet" }));
      await expect.element(page.getByRole("dialog", { name: "Edit" })).toBeVisible();
      await expect.poll(() => getComputedStyle(overlay()!).opacity).toBe("1");
    };
    await userEvent.fill(nameField(), "Changed");
    await userEvent.fill(nameField(), "Fictional name");
    await userEvent.keyboard("{Escape}");
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();

    await reopen();
    document.querySelector<HTMLElement>("[data-sync]")?.click();
    await expect
      .poll(() => panel()?.querySelector<HTMLInputElement>("[name=synced]")?.value)
      .toBe("From another device");
    await userEvent.keyboard("{Escape}");
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();

    await reopen();
    await userEvent.fill(nameField(), "Changed");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();
    expect(asked()).toBe(false);

    await reopen();
    await userEvent.fill(nameField(), "Changed");
    // Escape closes only the confirm, focus back on what opened it.
    const del = page.getByRole("button", { name: "Delete", exact: true });
    await userEvent.click(del);
    await expect.poll(asked).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(false);
    expect(location()).toBe("/sheet");
    await expect.poll(() => document.activeElement).toBe(del.element());
    await userEvent.click(del);
    await userEvent.click(page.getByRole("button", { name: "Yes, delete" }));
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();
    expect(asked()).toBe(false);

    await reopen();
    await userEvent.fill(nameField(), "Changed");
    await userEvent.click(page.getByRole("button", { name: "Save series" }));
    await userEvent.click(page.getByRole("button", { name: "All visits" }));
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();
    expect(asked()).toBe(false);

    await reopen();
    await userEvent.fill(nameField(), "Changed");
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(location).toBe("/");
    expect(asked()).toBe(false);
  });
});

describe("after a save (B-601)", () => {
  const save = () => userEvent.click(page.getByRole("button", { name: "Save", exact: true }));

  test.each([
    { how: "an error line", saveEnd: "refuseOnce", shown: () => panel()?.querySelector('[role="alert"]') },
    {
      how: "a marked field",
      saveEnd: "refuseField",
      shown: () => panel()?.querySelector('[aria-invalid="true"]'),
    },
  ] as const)("Back after a save refused with $how asks and keeps the edits", async ({ saveEnd, shown }) => {
    const { location } = await openSheet(saveEnd);
    await userEvent.fill(nameField(), "Changed");
    await save();
    await found(shown);
    pressBack();
    await expect.poll(asked).toBe(true);
    expect(location()).toBe("/sheet");
    await keep();
    await expect.element(nameField()).toHaveValue("Changed");
    expect(location()).toBe("/sheet");
    // A save that then succeeds (the refusal "once" only) closes without asking.
    if (saveEnd === "refuseOnce") {
      await save();
      await expect.poll(location).toBe("/");
      await expect.poll(overlay).toBeNull();
      expect(asked()).toBe(false);
    }
  });

  test("Back after a successful save closes without asking", async () => {
    const { location } = await openSheet("back");
    await userEvent.fill(nameField(), "Changed");
    await save();
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();
    expect(asked()).toBe(false);
  });
});

test("after Discard the exit still plays and focus returns to the opener", async () => {
  const { opener } = await openSheet();
  await userEvent.fill(nameField(), "Changed");
  await userEvent.keyboard("{Escape}");
  await expect.poll(asked).toBe(true);
  let exited = false;
  const observer = new MutationObserver(() => {
    if (overlay()?.hasAttribute("data-closing")) exited = true;
  });
  observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-closing"] });
  await discard();
  await expect.poll(overlay).toBeNull();
  observer.disconnect();
  expect(exited).toBe(true);
  await expect.poll(() => document.activeElement).toBe(opener.element());
});

describe("only the person's own changes ask (B-602)", () => {
  const syncArrives = async () => {
    // Past the touch, so what arrives can't be its result.
    // eslint-disable-next-line caretook/no-fixed-sleep -- the hook's window is time itself
    await new Promise((resolve) => setTimeout(resolve, OWN_CHANGE_MS + 100));
    document.querySelector<HTMLElement>("[data-sync]")?.click();
    await expect
      .poll(() => panel()?.querySelector<HTMLInputElement>("[name=synced]")?.value)
      .toBe("From another device");
  };

  test("a sync after the first touch is no change", async () => {
    const { location } = await openSheet();
    await userEvent.click(nameField());
    await syncArrives();
    await userEvent.keyboard("{Escape}");
    await expect.poll(location).toBe("/");
    expect(asked()).toBe(false);
  });

  test("the person's own change still asks after a sync", async () => {
    const { location } = await openSheet();
    await userEvent.fill(nameField(), "Changed");
    await syncArrives();
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(true);
    expect(location()).toBe("/sheet");
  });

  test("a change through TimeSelect still asks after a sync", async () => {
    await openSheet();
    const at = () => panel()?.querySelector<HTMLInputElement>("[name=at]");
    // A person picking a time has its select focused. Focus left on the sheet's dialog is blurred and
    // put back by React Aria half a second after it opens, about when this Escape comes, and a key
    // in that gap goes to the body, past the sheet.
    (await found(() => at()?.closest("[data-time-select]")?.querySelector("select"))).focus();
    await pickTime(at, "10:00");
    await syncArrives();
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(true);
  });
});

describe("a sheet on top of a changed one (B-602)", () => {
  function Stacked() {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const [more, setMore] = useState(false);
    return (
      <>
        <Link to="/sheet">Open the sheet</Link>
        <button type="button" hidden data-back onClick={() => void navigate(-1)} />
        {pathname === "/sheet" && (
          <Sheet guardChanges isOpen onOpenChange={(open) => !open && void navigate("/")} title="Edit">
            <label>
              Name <input name="name" defaultValue="Fictional name" />
            </label>
            <button type="button" onClick={() => setMore(true)}>
              More
            </button>
            <Sheet isOpen={more} onOpenChange={setMore} title="More">
              <p>Fictional details</p>
            </Sheet>
          </Sheet>
        )}
      </>
    );
  }

  async function openStacked() {
    const view = await renderInRouter(<Stacked />, { width: 800 });
    await userEvent.click(view.screen.getByRole("link", { name: "Open the sheet" }));
    await userEvent.fill(nameField(), "Changed");
    await userEvent.click(page.getByRole("button", { name: "More" }));
    await expect.element(page.getByRole("dialog", { name: "More" })).toBeVisible();
    return view;
  }

  test("Escape closes only the top sheet, without asking, then asks about the one under it; Back asks, Keep editing keeps both, Discard leaves; one blocker", async () => {
    const warn = vi.spyOn(console, "warn");
    const { location } = await openStacked();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelectorAll('[data-sheet="panel"]').length).toBe(1);
    expect(asked()).toBe(false);
    expect(location()).toBe("/sheet");
    await expect.element(nameField()).toHaveValue("Changed");
    // Escape reaches the sheet that holds focus, so wait for it to come back.
    await expect.poll(() => panel()?.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(asked).toBe(true);
    await keep();
    await expect.poll(asked).toBe(false);

    await userEvent.click(page.getByRole("button", { name: "More" }));
    await expect.element(page.getByRole("dialog", { name: "More" })).toBeVisible();
    pressBack();
    await expect.poll(asked).toBe(true);
    expect(location()).toBe("/sheet");
    await keep();
    await expect.poll(asked).toBe(false);
    expect(location()).toBe("/sheet");
    pressBack();
    await expect.poll(asked).toBe(true);
    await discard();
    await expect.poll(location).toBe("/");
    await expect.poll(overlay).toBeNull();
    expect(warn.mock.calls.flat().join(" ")).not.toContain("one blocker");
    warn.mockRestore();
  });
});

describe("under reduced motion (B-602)", () => {
  const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
  afterEach(async () => {
    await devtools().send("Emulation.setEmulatedMedia", { features: [] });
  });

  function StaysMounted() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open it
        </button>
        <Sheet guardChanges isOpen={open} onOpenChange={setOpen} title="Edit">
          <label>
            Name <input name="name" defaultValue="Fictional name" />
          </label>
        </Sheet>
      </>
    );
  }

  test("a sheet that stays mounted asks again after a Discard", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const view = await renderInRouter(<StaysMounted />, { width: 800 });
    const change = async () => {
      await userEvent.click(view.screen.getByRole("button", { name: "Open it" }));
      await userEvent.fill(nameField(), "Changed");
      await userEvent.keyboard("{Escape}");
      await expect.poll(asked).toBe(true);
    };
    await change();
    await discard();
    await expect.poll(overlay).toBeNull();
    await change();
  });
});
