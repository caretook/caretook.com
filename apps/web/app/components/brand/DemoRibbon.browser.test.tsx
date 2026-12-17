import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { Link } from "react-router";

import { renderInRouter } from "../../../test/device";
import { FullLogo, LoadingMark } from "./index";

// The demo build's "DEMO" ribbon on the logo (B-2603): there wherever the logo shows, said once to a
// screen reader, and an overlay that changes no size. No other build has it.

const ribbons = () => document.querySelectorAll("[data-demo-ribbon]");
const shownTails = () =>
  [...document.querySelectorAll<SVGElement>("[data-demo-tail]")]
    .filter((tail) => getComputedStyle(tail).display !== "none")
    .map((tail) => tail.dataset.demoTail);

/** The header's link round the logo, as the app frame has it in a group, with what stands next to it. */
const open = async (wordHiddenBelow?: "sm", width = 390) => {
  const { screen } = await renderInRouter(
    <div className="flex items-center gap-2 p-4">
      <Link to="/" className="shrink-0">
        <FullLogo wordHiddenBelow={wordHiddenBelow} />
      </Link>
      <button type="button">Next</button>
    </div>,
    { width },
  );
  const link = screen.getByRole("link");
  await expect.element(link).toBeVisible();
  return link;
};
const size = (el: Element) => {
  const { width, height } = el.getBoundingClientRect();
  return { width, height };
};

afterEach(() => vi.unstubAllEnvs());

describe("on the demo build", () => {
  beforeEach(() => vi.stubEnv("DEMO_BUILD", "true"));

  test("the full logo has it, its tail behind the words, and the link says Demo once", async () => {
    const link = await open();
    await expect.element(link).toHaveAccessibleName("Caretook Demo");
    expect(ribbons()).toHaveLength(1);
    expect(shownTails()).toEqual(["long"]);
  });

  test.each([
    [390, "short"],
    [800, "long"],
  ])("with the words hidden on a phone, at %i the tail is %s", async (width, tail) => {
    const link = await open("sm", width);
    await expect.element(link).toHaveAccessibleName("Caretook Demo");
    expect(shownTails()).toEqual([tail]);
  });

  test("a tap on the part outside the mark isn't the logo's", async () => {
    const link = await open("sm");
    const { right, top, height } = link.element().getBoundingClientRect();
    const under = document.elementFromPoint(right + 3, top + height / 3);
    expect(link.element().contains(under)).toBe(false);
  });

  test("the loading screen's mark has it, with nothing more to hear", async () => {
    await renderInRouter(<LoadingMark message="Getting the page…" />);
    await expect.element(page.getByRole("status")).toBeVisible();
    expect(ribbons()).toHaveLength(1);
    expect(shownTails()).toEqual(["short"]);
    expect(document.querySelectorAll("[data-demo-ribbon] svg:not([aria-hidden=true])")).toHaveLength(0);
  });
});

test.each([[undefined], ["sm"]] as const)("it changes no size (words hidden below %s)", async (hidden) => {
  const plain = size((await open(hidden)).element());
  expect(ribbons()).toHaveLength(0);
  document.body.replaceChildren();
  vi.stubEnv("DEMO_BUILD", "true");
  const stamped = size((await open(hidden)).element());
  expect(ribbons()).toHaveLength(1);
  expect(stamped).toEqual(plain);
});

test("any other build: no ribbon, and the link is Caretook", async () => {
  const link = await open();
  await expect.element(link).toHaveAccessibleName("Caretook");
  expect(ribbons()).toHaveLength(0);
});
