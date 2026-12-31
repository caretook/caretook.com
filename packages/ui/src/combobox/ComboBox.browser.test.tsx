import type { ComponentProps, ReactNode } from "react";
import type { ComboBoxOption } from "./index";

import { useEffect, useMemo, useRef, useState } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../test/render";
import { found, waitUntil } from "../../test/found";
import { Button, Sheet } from "../index";
import { ComboBox } from "./index";

// A combo box that takes the cursor itself (`focusOnMount`, `reopenOn`) low in
// a sheet on a phone (420×900): focusing it scrolls the sheet, and its list
// still shows. Every name is made up.

const OPTIONS = [
  { id: "rosa", label: "Rosa Delgado" },
  { id: "ivo", label: "Ivo Marsh" },
];
type Props = Partial<ComponentProps<typeof ComboBox>>;

const onClose = vi.fn();
beforeEach(() => void onClose.mockReset());

function Person({ start = "", ...props }: Props & { start?: string }) {
  const [text, setText] = useState(start);
  return (
    <ComboBox
      label="Person"
      options={OPTIONS}
      inputValue={text}
      onInputChange={setText}
      onSelect={() => undefined}
      onClose={onClose}
      {...props}
    />
  );
}

/** Change, replaced by the field further down: past the sheet's bottom edge once Change is at it. */
function Swap({ start, ...props }: Props & { start?: string }) {
  const [picking, setPicking] = useState(false);
  if (!picking) return <Button onClick={() => setPicking(true)}>Change</Button>;
  return (
    <div style={{ paddingTop: 160 }}>
      <Person {...(start !== undefined && { start })} {...props} focusOnMount />
    </div>
  );
}

/** A filter at the top of the sheet, and the field off its bottom edge. */
function Filtered() {
  const [filter, setFilter] = useState(0);
  return (
    <>
      <Button onClick={() => setFilter((n) => n + 1)}>Filter</Button>
      <div style={{ height: 1200 }} />
      <Person reopenOn={filter} />
    </>
  );
}

const inSheet = (children: React.ReactNode) =>
  renderInRouter(
    <Sheet isOpen onOpenChange={() => undefined} title="Round">
      {children}
      <div style={{ height: 800 }} />
    </Sheet>,
  );
const PANEL = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const FIELD = () => document.querySelector<HTMLInputElement>("input[role=combobox]");
const LIST = () => document.querySelector("[role=listbox]");
const option = page.getByRole("option", { name: "Rosa Delgado", exact: true });
const focused = () => waitUntil(() => FIELD() && document.activeElement === FIELD(), "the field");
const frames = async (n = 10) => {
  for (let i = 0; i < n; i++) await new Promise((done) => requestAnimationFrame(done));
};

/** Opens the sheet with Change at its bottom edge, and presses it: the field's focus scrolls the sheet. */
const change = async (props: Props & { start?: string } = {}) => {
  await inSheet(
    <>
      <div style={{ height: 1200 }} />
      <Swap {...props} />
    </>,
  );
  const button = page.getByRole("button", { name: "Change", exact: true });
  (await found(() => button.query())).scrollIntoView({ block: "end" });
  await frames();
  const before = PANEL()?.scrollTop ?? 0;
  await userEvent.click(button);
  await focused();
  await frames();
  expect(PANEL()?.scrollTop).toBeGreaterThan(before);
};

describe("focused as it appears, in a sheet that scrolls to it", () => {
  test("shows its list and keeps it; a scroll by the person closes it, and it stays closed", async () => {
    await change();
    await expect.element(option).toBeVisible();
    await frames();
    expect(LIST()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    PANEL()?.scrollBy(0, -40);
    await expect.poll(LIST).toBeNull();
    await frames();
    expect(LIST()).toBeNull();
    expect(document.activeElement).toBe(FIELD());
  });

  test("a pick and Escape close it, and it stays closed", async () => {
    await change();
    await userEvent.click(option);
    await expect.poll(LIST).toBeNull();
    await frames();
    expect(LIST()).toBeNull();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(option).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.poll(LIST).toBeNull();
    await frames();
    expect(LIST()).toBeNull();
  });

  test('opensOn="typing" opens nothing until typed in', async () => {
    await change({ opensOn: "typing", start: "Ro" });
    expect(LIST()).toBeNull();
    await userEvent.keyboard("s");
    await expect.element(option).toBeVisible();
  });
});

test("a filter that puts the cursor back in a field out of view opens its list", async () => {
  await inSheet(<Filtered />);
  await userEvent.click(page.getByRole("button", { name: "Filter", exact: true }));
  await focused();
  await expect.element(option).toBeVisible();
  await frames();
  expect(LIST()).not.toBeNull();
  expect(PANEL()?.scrollTop).toBeGreaterThan(0);
});

test("a titled section that loses a choice as you type keeps its name, and the rest can be picked", async () => {
  const onSelect = vi.fn();
  /** The sections filtered by what's typed, each keeping its id. */
  function Titled() {
    const [text, setText] = useState("");
    const matches = (options: ComboBoxOption[]) =>
      options.filter((o) => o.label.toLowerCase().includes(text.toLowerCase()));
    return (
      <ComboBox
        label="Person"
        options={[]}
        sections={[
          { id: "family", heading: "Family", options: matches(OPTIONS) },
          { id: "friends", heading: "Friends", options: matches([{ id: "ada", label: "Ada Marsh" }]) },
        ]}
        inputValue={text}
        onInputChange={setText}
        onSelect={onSelect}
      />
    );
  }
  await inSheet(<Titled />);
  await userEvent.click(page.getByRole("combobox", { name: "Person" }));
  await expect.element(option).toBeVisible();
  await userEvent.keyboard("marsh");
  await expect.element(option).not.toBeInTheDocument();
  const family = page.getByRole("group", { name: "Family", exact: true });
  await expect.element(family.getByRole("option", { name: "Ivo Marsh", exact: true })).toBeVisible();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
  expect(onSelect.mock.calls).toEqual([["ada"]]);
});

test("on a page that scrolls, the arrow keys reach both ends of a long list without moving the page", async () => {
  const onSelect = vi.fn();
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, label: `Person ${i}` }));
  await renderInRouter(
    <div style={{ paddingTop: 100, paddingBottom: 2000 }}>
      <Person options={many} onSelect={onSelect} />
    </div>,
  );
  const active = () => document.getElementById(FIELD()?.getAttribute("aria-activedescendant") ?? "");
  /** Presses `key`: the option `label` is the active one, in view in the list, and the page hasn't moved. */
  const moves = async (key: string, label: string) => {
    await userEvent.keyboard(key);
    await expect.poll(() => active()?.textContent).toBe(label);
    await frames();
    expect(window.scrollY).toBe(0);
    const at = active()?.getBoundingClientRect();
    const box = LIST()?.parentElement?.getBoundingClientRect();
    expect(at?.top).toBeGreaterThanOrEqual(box?.top ?? Infinity);
    expect(at?.bottom).toBeLessThanOrEqual(box?.bottom ?? 0);
  };
  await userEvent.click(page.getByRole("combobox", { name: "Person" }));
  await moves("{ArrowUp}", "Person 39");
  // A scroll by the person still closes it.
  window.scrollBy(0, 40);
  await expect.poll(LIST).toBeNull();
  window.scrollTo(0, 0);
  await frames();
  await moves("{ArrowDown}", "Person 0");
  await userEvent.keyboard("{Enter}");
  expect(onSelect.mock.calls).toEqual([["p0"]]);
});

test("with room to spare, a long list stops at its cap and scrolls to its last option", async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, label: `Person ${i}` }));
  await renderInRouter(<Person options={many} />);
  await userEvent.click(page.getByRole("combobox", { name: "Person" }));
  const box = () => LIST()?.parentElement;
  await expect.poll(() => box()?.offsetHeight).toBeLessThanOrEqual(288);
  // The cap isn't the window's edge: there's room below it.
  expect(box()?.getBoundingClientRect().bottom).toBeLessThan(window.innerHeight - 100);
  expect(box()?.scrollTop).toBe(0);
  await userEvent.keyboard("{ArrowUp}");
  await expect.poll(() => box()?.scrollTop).toBeGreaterThan(0);
  const last = page.getByRole("option", { name: "Person 29", exact: true });
  await expect.element(last).toHaveAttribute("data-focused", "true");
  const at = last.element().getBoundingClientRect();
  const edges = box()?.getBoundingClientRect();
  expect(at.top).toBeGreaterThanOrEqual(edges?.top ?? Infinity);
  expect(at.bottom).toBeLessThanOrEqual(edges?.bottom ?? 0);
});

describe("left before its list shows", () => {
  /** Acts as soon as the field has focus, before the next frame. */
  const onFocus = (act: (field: HTMLElement) => void) =>
    document.addEventListener(
      "focusin",
      (e) => {
        if (e.target instanceof HTMLInputElement) act(e.target);
      },
      { once: true },
    );

  test("Escape: it stays closed", async () => {
    onFocus((field) =>
      queueMicrotask(() =>
        field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })),
      ),
    );
    await renderInRouter(<Person focusOnMount />);
    await focused();
    await expect.poll(() => onClose.mock.calls).toEqual([["escape"]]);
    await frames();
    expect(LIST()).toBeNull();
  });

  test("blur: it stays closed", async () => {
    onFocus((field) => queueMicrotask(() => field.blur()));
    await renderInRouter(<Person focusOnMount />);
    await expect.poll(() => onClose.mock.calls).toEqual([["blur", null]]);
    await frames();
    expect(LIST()).toBeNull();
  });
});

test("a press that is over names nothing: a later blur is to nowhere, though the control stopped its click", async () => {
  await renderInRouter(
    <>
      <div onClickCapture={(e) => e.nativeEvent.stopImmediatePropagation()}>
        <Button>Elsewhere</Button>
      </div>
      <Person />
    </>,
  );
  await userEvent.click(page.getByRole("button", { name: "Elsewhere" }));
  const field = await found(() => document.querySelector<HTMLInputElement>("input[role=combobox]"));
  field.focus();
  await frames();
  field.blur();
  await expect.poll(() => onClose.mock.calls).toEqual([["blur", null]]);
});

test("staysOpen: a pick leaves the list open for the next one, and Escape closes it", async () => {
  const onSelect = vi.fn();
  /** Each pick leaves the list, as a link picker's does. */
  function Several() {
    const [text, setText] = useState("");
    const [picked, setPicked] = useState<string[]>([]);
    const left = useMemo(() => OPTIONS.filter((o) => !picked.includes(o.id)), [picked]);
    return (
      <Person
        staysOpen
        inputValue={text}
        onInputChange={setText}
        options={left}
        onSelect={(id) => {
          onSelect(id);
          setPicked((p) => [...p, id]);
        }}
      />
    );
  }
  await renderInRouter(<Several />);
  await userEvent.click(page.getByRole("combobox", { name: "Person" }));
  await expect.element(option).toBeVisible();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect.poll(() => onSelect.mock.calls).toEqual([["rosa"]]);
  await frames();
  await expect.element(page.getByRole("option", { name: "Ivo Marsh", exact: true })).toBeVisible();
  expect(document.activeElement).toBe(FIELD());
  await userEvent.keyboard("{Escape}");
  await expect.poll(LIST).toBeNull();
});

test("submitsOnEnter: Enter submits its form with the list open, unless a choice is highlighted", async () => {
  const onSelect = vi.fn();
  const sent: string[] = [];
  await renderInRouter(
    <form
      onSubmit={(e) => {
        e.preventDefault();
        sent.push(new FormData(e.currentTarget).get("who") as string);
      }}
    >
      <Person onSelect={onSelect} submitsOnEnter control={{ id: "who", name: "who" }} />
    </form>,
  );
  await userEvent.click(page.getByRole("combobox", { name: "Person" }));
  await expect.element(option).toBeVisible();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(onSelect.mock.calls).toEqual([["rosa"]]);
  expect(sent).toEqual([]);
  await userEvent.fill(page.getByRole("combobox", { name: "Person" }), "Aunt Bea");
  await expect.element(page.getByRole("listbox")).toBeVisible();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => sent).toEqual(["Aunt Bea"]);
});

const SAVE = (
  <button type="submit" disabled>
    Save
  </button>
);

// B-3132: a Save disabled only by its fieldset is disabled too.
test.each([
  ["its own", SAVE],
  [
    "its fieldset's",
    <fieldset disabled key="fieldset">
      <button type="submit">Save</button>
    </fieldset>,
  ],
])(
  "submitsOnEnter: while the form's Save is disabled (busy, offline; %s), Enter sends nothing",
  async (_, save) => {
    const sent = vi.fn();
    await renderInRouter(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sent();
        }}
      >
        <Person submitsOnEnter control={{ id: "who", name: "who" }} />
        {save}
      </form>,
    );
    await userEvent.fill(page.getByRole("combobox", { name: "Person" }), "Aunt Bea");
    await expect.element(page.getByRole("listbox")).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await frames();
    expect(sent).not.toHaveBeenCalled();
  },
);

/** A finger's tap by Chrome DevTools: a scripted click scrolls to its target first, and a scroll closes the list. */
const tap = async (el: Element) => {
  const devtools = cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
  // DevTools takes points of the whole page; the test is in a frame of it.
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  const box = el.getBoundingClientRect();
  const x = (frame?.left ?? 0) + (box.left + box.width / 2) * scale;
  const y = (frame?.top ?? 0) + (box.top + box.height / 2) * scale;
  await devtools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await devtools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};

/** The field in a native modal dialog as wide and tall as the screen, which makes all outside it inert. */
function InDialog({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-label="Check"
      style={{ width: "100vw", height: "100vh", maxWidth: "none", maxHeight: "none", margin: 0 }}
    >
      {/* The dialog opens with the focus here, not in the field. */}
      <Button>Close</Button>
      {children}
    </dialog>
  );
}

test("in a native modal dialog its list is over the dialog: picked by a tap, and by the keyboard", async () => {
  const onSelect = vi.fn();
  await renderInRouter(
    <InDialog>
      <Person onSelect={onSelect} />
    </InDialog>,
  );
  const field = page.getByRole("combobox", { name: "Person" });
  await userEvent.click(field);
  const ivo = await found(() => page.getByRole("option", { name: "Ivo Marsh" }).query());
  await waitUntil(() => {
    const box = ivo.getBoundingClientRect();
    return ivo.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  }, "the option over the dialog");
  await tap(ivo);
  await expect.poll(() => onSelect.mock.calls.length).toBe(1);
  expect(onSelect).toHaveBeenLastCalledWith("ivo");
  await userEvent.click(field);
  await expect.element(page.getByRole("option", { name: "Rosa Delgado" })).toBeVisible();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(onSelect).toHaveBeenLastCalledWith("rosa");
});
