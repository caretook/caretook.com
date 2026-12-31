import { ChevronDown, Pin, Plus } from "lucide-react";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { textContrast } from "../test/contrast";
import { renderInRouter } from "../test/render";
import { Button, IconButton, Menu } from "./index";

const classSet = (el: Element) => [...el.classList].sort();

describe("Button", () => {
  test.each(["light", "dark"] as const)(
    "in %s variant link is a button that reads as a link: it acts, and its text clears 4.5:1 on the page and a card",
    async (theme) => {
      let clicks = 0;
      const { screen } = await renderInRouter(
        <>
          {(["bg-base-200", "bg-base-100"] as const).map((surface) => (
            <div key={surface} className={`${surface} p-2`}>
              <Button variant="link" onClick={() => clicks++}>
                Type instead
              </Button>
            </div>
          ))}
        </>,
        { theme },
      );
      const links = screen.getByRole("button", { name: "Type instead" });
      await expect.element(links.first()).toHaveAttribute("type", "button");
      await userEvent.click(links.first());
      expect(clicks).toBe(1);
      for (const el of links.elements()) expect(textContrast(el)).toBeGreaterThanOrEqual(4.5);
    },
  );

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

  test("grows with its words: one line keeps its size's height, two lines keep room above and below; icon-only stays square (B-4750)", async () => {
    const sizes = ["lg", "md", "sm", "xs"] as const;
    await renderInRouter(
      <div style={{ width: "9rem" }}>
        {sizes.map((size) => (
          <div key={size} data-of={size}>
            <Button size={size}>Guardar</Button>
            <Button size={size} block>
              Iniciar sesión con una llave de acceso
            </Button>
            <Button size={size} icon={Plus} label="Agregar" />
          </div>
        ))}
      </div>,
    );
    for (const size of sizes) {
      const boxes = [...document.querySelectorAll(`[data-of="${size}"] > button`)];
      const [one, two, icon] = boxes.map((button) => button.getBoundingClientRect()) as [
        DOMRect,
        DOMRect,
        DOMRect,
      ];
      expect(icon.width, `${size}, an icon is square`).toBeCloseTo(icon.height, 1);
      expect(one.height, `${size}, one line`).toBeCloseTo(icon.height, 1);
      const range = document.createRange();
      range.selectNodeContents(boxes[1]!);
      const text = range.getBoundingClientRect();
      expect(two.height, `${size}, wrapped`).toBeGreaterThan(one.height);
      const { paddingTop, paddingBottom, lineHeight } = getComputedStyle(boxes[1]!);
      const above = text.top - two.top;
      const below = two.bottom - text.bottom;
      // Fonts put their words a little higher or lower in the line: a sixth of it, no more.
      const slack = parseFloat(lineHeight) / 6;
      expect(parseFloat(paddingTop), `${size}, padded`).toBeGreaterThan(0);
      expect(above, `${size}, above`).toBeGreaterThanOrEqual(parseFloat(paddingTop) - slack);
      expect(below, `${size}, below`).toBeGreaterThanOrEqual(parseFloat(paddingBottom) - slack);
      expect(Math.abs(above - below), `${size}, centred`).toBeLessThanOrEqual(slack);
    }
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
      <Button icon={Plus} label="Add contact" variant="primary" size="sm" />,
    );
    const button = screen.getByRole("button", { name: "Add contact" });
    await expect.element(button).toHaveAttribute("title", "Add contact");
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

describe("a ghost button's hover", () => {
  const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
  const motion = (features: object[]) => devtools().send("Emulation.setEmulatedMedia", { features });
  afterEach(() => motion([]));

  test("fills with base-300, not the page's colour, on the page and on a card, for a Button and a Menu", async () => {
    // Without motion, the hover's fill is read as it ends up.
    await motion([{ name: "prefers-reduced-motion", value: "reduce" }]);
    const items = [{ id: "edit", label: "Edit", onAction: () => undefined }];
    const ghosts = (where: string) => (
      <>
        <Button variant="ghost">{`Tag ${where}`}</Button>
        <Button variant="dangerQuiet">{`Remove ${where}`}</Button>
        <Menu label={`More ${where}`} variant="ghost" items={items}>
          <Plus className="size-4" aria-hidden="true" />
        </Menu>
      </>
    );
    const { screen } = await renderInRouter(
      <>
        <div className="bg-base-200 p-2" data-testid="page">
          {ghosts("page")}
          <div className="bg-base-100 p-2" data-testid="card">
            {ghosts("card")}
          </div>
        </div>
        <div className="bg-base-300" data-testid="fill" />
      </>,
    );
    const bg = (el: Element) => getComputedStyle(el).backgroundColor;
    const fill = bg(screen.getByTestId("fill").element());
    expect(fill).not.toBe(bg(screen.getByTestId("page").element()));
    for (const name of ["Tag", "Remove", "More"])
      for (const where of ["page", "card"]) {
        const el = screen.getByRole("button", { name: `${name} ${where}` }).element();
        await userEvent.hover(el);
        expect(bg(el), `${name} on the ${where}`).toBe(fill);
        await userEvent.unhover(el);
      }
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
