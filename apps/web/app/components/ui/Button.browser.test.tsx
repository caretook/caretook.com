import { ChevronDown, Pin, Plus } from "lucide-react";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { Button, IconButton } from "./index";

const classSet = (el: Element) => [...el.classList].sort();

describe("Button", () => {
  test("busy disables it and shows the busy label, or keeps its text without one", async () => {
    const { screen } = await renderInRouter(
      <>
        <Button variant="primary" busy busyLabel="Saving…">
          Save
        </Button>
        <Button busy>Decline</Button>
      </>,
    );
    await expect.element(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await expect.element(screen.getByRole("button", { name: "Save" })).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Decline" })).toBeDisabled();
  });

  test("is a plain button by default, so it never submits a form by itself", async () => {
    let submits = 0;
    const { screen } = await renderInRouter(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submits++;
        }}
      >
        <Button icon={Plus}>Add</Button>
      </form>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(submits).toBe(0);
  });

  test("with `to` it's a link to that place", async () => {
    const { screen, location } = await renderInRouter(
      <Button to="/somewhere?x=1" variant="primary">
        Continue
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Continue" });
    await expect.element(link).toHaveAttribute("href", "/somewhere?x=1");
    await userEvent.click(link);
    await expect.poll(location).toBe("/somewhere?x=1");
  });

  test("with `href` it's a plain anchor the router leaves alone", async () => {
    const { screen } = await renderInRouter(
      <Button href="https://calendar.example.test/add" target="_blank" rel="noreferrer" data-probe="">
        Add to Google
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Add to Google" });
    await expect.element(link).toHaveAttribute("href", "https://calendar.example.test/add");
    await expect.element(link).toHaveAttribute("target", "_blank");
  });

  test("a submit Button submits its form once, however quickly it's tapped", async () => {
    let submits = 0;
    function Form() {
      const [busy, setBusy] = useState(false);
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submits++;
            setBusy(true);
          }}
        >
          <Button type="submit" variant="primary" busy={busy} busyLabel="Saving…">
            Save
          </Button>
        </form>
      );
    }
    const { screen } = await renderInRouter(<Form />);
    await userEvent.dblClick(screen.getByRole("button", { name: "Save" }));
    await expect.element(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Saving…" }), { force: true });
    expect(submits).toBe(1);
  });

  test("icon only: its label is the accessible name and the tooltip", async () => {
    const { screen } = await renderInRouter(
      <Button icon={Plus} label="Add provider" variant="primary" size="sm" />,
    );
    const button = screen.getByRole("button", { name: "Add provider" });
    await expect.element(button).toHaveAttribute("title", "Add provider");
    await expect.element(button).toHaveTextContent("");
  });

  test("pressed makes a toggle (aria-pressed), on and off", async () => {
    function Toggle() {
      const [on, setOn] = useState(false);
      return <Button icon={Pin} label="Pin" pressed={on} onClick={() => setOn((p) => !p)} />;
    }
    const { screen } = await renderInRouter(<Toggle />);
    const button = screen.getByRole("button", { name: "Pin" });
    await expect.element(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);
    await expect.element(button).toHaveAttribute("aria-pressed", "true");
  });

  test("expanded and controls make a disclosure, and a plain button is neither toggle nor disclosure", async () => {
    const { screen } = await renderInRouter(
      <>
        <Button icon={ChevronDown} label="Show the summary" expanded={false} controls="summary" />
        <Button expanded controls="details">
          Details
        </Button>
        <Button>Cancel</Button>
        <div id="summary" />
        <div id="details" />
      </>,
    );
    const icon = screen.getByRole("button", { name: "Show the summary" });
    await expect.element(icon).toHaveAttribute("aria-expanded", "false");
    await expect.element(icon).toHaveAttribute("aria-controls", "summary");
    const text = screen.getByRole("button", { name: "Details" });
    await expect.element(text).toHaveAttribute("aria-expanded", "true");
    await expect.element(text).toHaveAttribute("aria-controls", "details");
    const plain = screen.getByRole("button", { name: "Cancel" });
    await expect.element(plain).not.toHaveAttribute("aria-pressed");
    await expect.element(plain).not.toHaveAttribute("aria-expanded");
    await expect.element(plain).not.toHaveAttribute("aria-controls");
  });

  test("an IconButton is the icon-only Button: the same element, name and classes", async () => {
    const { screen } = await renderInRouter(
      <>
        <div data-probe="icon">
          <IconButton label="Pin" icon={Pin} pressed onPress={() => undefined} expanded controls="x" />
          <IconButton label="Rows" icon={Plus} onPress={() => undefined} size="md" className="join-item" />
          <IconButton label="Open" icon={Plus} to="/somewhere" />
        </div>
        <div data-probe="button">
          <Button
            label="Pin"
            icon={Pin}
            variant="ghost"
            size="sm"
            pressed
            onClick={() => undefined}
            expanded
            controls="x"
          />
          <Button
            label="Rows"
            icon={Plus}
            variant="ghost"
            size="md"
            onClick={() => undefined}
            className="join-item"
          />
          <Button label="Open" icon={Plus} variant="ghost" size="sm" to="/somewhere" prefetch="render" />
        </div>
      </>,
    );
    const shape = (el: Element) => ({
      tag: el.tagName,
      name: el.getAttribute("aria-label"),
      title: el.getAttribute("title"),
      classes: classSet(el),
      attrs: [...el.attributes]
        .map((a) => `${a.name}=${a.name === "class" ? "" : a.value}`)
        .sort()
        .join(" "),
      icon: el.querySelector("svg")?.getAttribute("class"),
    });
    const rendered = (probe: string) => [...document.querySelector(`[data-probe="${probe}"]`)!.children];
    expect(rendered("icon").map(shape)).toEqual(rendered("button").map(shape));
    await expect
      .element(screen.getByRole("button", { name: "Pin" }).first())
      .toHaveAttribute("aria-pressed", "true");
  });
});

describe("an aria-disabled button", () => {
  /** Chrome DevTools, for media emulation (Vitest types the session loosely). */
  const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
  const motion = (features: object[]) => devtools().send("Emulation.setEmulatedMedia", { features });
  afterEach(() => motion([]));

  const look = (el: Element) => {
    const s = getComputedStyle(el);
    const { color, backgroundColor, backgroundImage, borderColor, borderStyle, boxShadow } = s;
    const { translate, scale, opacity, cursor, textDecorationLine } = s;
    return {
      ...{ color, backgroundColor, backgroundImage, borderColor, borderStyle, boxShadow },
      ...{ translate, scale, opacity, cursor, textDecorationLine },
    };
  };

  // Unlike a plain click, `force` doesn't wait for the button to be enabled, so it's a real press where it stands.
  const press = (el: Element) => userEvent.click(el, { force: true });

  test("a press on it takes the focus and leaves it looking the same, in every variant", async () => {
    // Without motion, each state's look is read as it ends up.
    await motion([{ name: "prefers-reduced-motion", value: "reduce" }]);
    const variants = [
      { variant: "primary" },
      {},
      { variant: "ghost" },
      { variant: "dangerQuiet" },
      { pressed: true },
      { pressed: false },
    ] as const;
    const { screen } = await renderInRouter(
      <>
        <input aria-label="Before" />
        {variants.map((props, i) => (
          <Button key={i} {...props} aria-disabled>
            {`Done ${i}`}
          </Button>
        ))}
      </>,
    );
    for (const i of variants.keys()) {
      (screen.getByLabelText("Before").element() as HTMLElement).focus();
      const el = screen.getByRole("button", { name: `Done ${i}` }).element() as HTMLButtonElement;
      const rest = look(el);
      await userEvent.hover(el, { force: true });
      expect(look(el), `variant ${i}`).toEqual(rest);
      let down: object | null = null;
      const onDown = () => (down = el.matches(":hover:active") ? look(el) : null);
      el.addEventListener("mousedown", onDown);
      await press(el);
      el.removeEventListener("mousedown", onDown);
      expect(document.activeElement, `variant ${i}`).toBe(el);
      expect(down, `the look while it's down, variant ${i}`).toEqual(rest);
      expect(look(el), `variant ${i}`).toEqual(rest);
      expect(rest.cursor).toBe("default");
    }
  });

  test("as a link, or really disabled, it still takes no pointer", async () => {
    const { screen } = await renderInRouter(
      <>
        <Button href="https://example.test/" aria-disabled>
          Export
        </Button>
        <Button disabled aria-disabled>
          Save
        </Button>
      </>,
    );
    for (const el of [
      screen.getByRole("link", { name: "Export" }),
      screen.getByRole("button", { name: "Save" }),
    ])
      expect(getComputedStyle(el.element()).pointerEvents).toBe("none");
  });
});
