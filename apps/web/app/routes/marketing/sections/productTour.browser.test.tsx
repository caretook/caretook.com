import { Link } from "react-router";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../../test/device";
import { content } from "../features/content";
import { homeContent } from "../home/content";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { ProductTour } from "./ProductTour";
import type { TourView } from "./types";

// The product tour on one device: the switches, the keyboard, the round
// buttons, a scroll of the track and the address each end with one view shown, pressed and described.
// What the views say is home/content.test.ts's.

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const motion = (value: "reduce" | "no-preference") =>
  devtools().send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });

beforeEach(() => motion("no-preference"));
afterEach(() => devtools().send("Emulation.setEmulatedMedia", { features: [] }));

const { tour } = homeContent;
const ids = tour.views.map((v) => v.id);

const section = (id: string) => document.getElementById(id) as HTMLElement;
const track = (id: string) => section(id).querySelector("[data-track]") as HTMLElement;
const panels = (id: string) => [...section(id).querySelectorAll<HTMLElement>("[data-view]")];
const switches = (id: string) => [...section(id).querySelectorAll<HTMLElement>("[aria-pressed]")];

const steps = (id: string) => [
  ...section(id).querySelectorAll<HTMLElement>("[data-pictures] [role=group] button"),
];
/** Which of Back and Next are dimmed. */
const dimmed = (id: string) => steps(id).map((b) => b.ariaDisabled === "true");
/** How far the round buttons' middles are from the middle of the picture that shows, and the gap from each 44 px target (4 px beyond the drawn button) to the picture, negative when over it. */
const stepPlaces = (id: string) => {
  const shown = panels(id).find((p) => p.ariaHidden === "false");
  const picture = shown?.querySelector("figure")?.getBoundingClientRect() ?? new DOMRect();
  return steps(id).map((b, i) => {
    const box = b.getBoundingClientRect();
    return {
      off: Math.abs(box.top + box.height / 2 - picture.top - picture.height / 2),
      gap: i ? box.left - 4 - picture.right : picture.left - (box.right + 4),
      inPage: box.left - 4 >= 0 && box.right + 4 <= document.documentElement.clientWidth,
      sideOK: i ? box.left >= picture.right : box.right <= picture.left,
    };
  });
};
const besidePicture = (id: string) =>
  expect
    .poll(() =>
      stepPlaces(id).filter(({ off, gap, inPage, sideOK }) => off < 4 && gap >= 4 && inPage && sideOK),
    )
    .toHaveLength(2);

/** The view each part of the tour says is showing: they agree when all are one id. */
const showing = (id: string, views: TourView[]) => {
  const frame = track(id).getBoundingClientRect();
  const described = [...section(id).querySelectorAll("p")].filter(
    (p) => p.checkVisibility() && !p.closest('[aria-hidden="true"]'),
  );
  return {
    pressed: switches(id).flatMap((b, i) => (b.ariaPressed === "true" ? [views[i]?.id] : [])),
    exposed: panels(id).flatMap((p) => (p.ariaHidden === "true" ? [] : [p.dataset.view])),
    inFrame: panels(id).flatMap((p) =>
      Math.abs(p.getBoundingClientRect().left - frame.left) < 1 ? [p.dataset.view] : [],
    ),
    // Once per place it's read, so a text shown twice names its view twice.
    described: described.flatMap((p) => views.filter((v) => v.body[0] === p.textContent).map((v) => v.id)),
  };
};
const only = (view: string | undefined) => ({
  pressed: [view],
  exposed: [view],
  inFrame: [view],
  described: [view],
});

describe.each([420, 1280])("home's tour at %i", (width) => {
  test("every view is in the page, and a click, the keys, a scroll and a new width each end on one", async () => {
    await openMarketing("/", { width });
    const shows = (view: string | undefined) =>
      expect.poll(() => showing(tour.id, tour.views)).toEqual(only(view));
    await shows(ids[0]);
    expect(panels(tour.id).map((p) => p.dataset.view)).toEqual(ids);
    panels(tour.id).forEach((panel, i) => {
      expect(panel.textContent).toContain(tour.views[i]?.body[0]);
      expect(panel.querySelector("img")?.alt).toBe(tour.views[i]?.image.alt);
    });
    const buttons = switches(tour.id);
    const el = track(tour.id);
    section(tour.id).scrollIntoView({ block: "center" });
    const { scrollY } = window;

    // Where the pictures are on the way to the next view: one is partly past the track's edge, and cut off there.
    let moving = 0;
    const strays: Element[] = [];
    const watch = () => {
      const frame = el.getBoundingClientRect();
      if (el.scrollLeft % el.clientWidth) moving++;
      const beside = document.elementsFromPoint(frame.left - 2, frame.top + frame.height / 2);
      strays.push(...beside.filter((e) => e.closest("[data-view]")));
    };
    el.addEventListener("scroll", watch);
    await userEvent.click(buttons[1] as HTMLElement);
    await shows(ids[1]);
    el.removeEventListener("scroll", watch);
    expect(moving, "it slides to a neighbour").toBeGreaterThan(0);
    expect(strays, "no picture outside the track").toEqual([]);

    for (const [key, at] of [
      ["End", 3],
      ["End", 3],
      ["ArrowRight", 0],
      ["Home", 0],
      ["ArrowLeft", 3],
      ["ArrowLeft", 2],
      ["Home", 0],
      ["ArrowRight", 1],
    ] as const) {
      await userEvent.keyboard(`{${key}}`);
      expect(document.activeElement, key).toBe(buttons[at]);
      await shows(ids[at]);
    }
    // A swipe: a finger on the track, then its scroll.
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    el.scrollTo({ left: el.clientWidth * 2, behavior: "instant" });
    await shows(ids[2]);

    // Next, then Back, a view at a time: at the end one is dimmed, keeps focus and doesn't go round.
    const [back, next] = steps(tour.id) as [HTMLElement, HTMLElement];
    for (const button of [back, next]) expect(button.getAttribute("aria-controls")).toBe(el.id);
    expect(dimmed(tour.id)).toEqual([false, false]);
    for (const [button, at] of [
      [next, 3],
      [next, 3],
      [back, 2],
      [back, 1],
      [back, 0],
      [back, 0],
    ] as const) {
      // By force, as a click otherwise waits for a dimmed button to come on.
      await userEvent.click(button, { force: true });
      expect(document.activeElement).toBe(button);
      await shows(ids[at]);
      expect(dimmed(tour.id)).toEqual([at === 0, at === 3]);
      await besidePicture(tour.id);
    }
    // Presses quicker than the slide each count.
    for (let i = 0; i < 2; i++) next.click();
    await shows(ids[2]);
    // A switch far from where a slide is going, pressed during it, still ends on its view.
    next.click();
    await expect.poll(() => el.scrollLeft % el.clientWidth).toBeGreaterThan(0);
    buttons[0]?.click();
    await shows(ids[0]);
    for (let i = 0; i < 2; i++) next.click();
    await shows(ids[2]);
    expect(window.scrollY, "the page stays").toBe(scrollY);
    expect(scrollsSideways(), "no sideways scroll").toBe(false);

    // 900 px is the last width of the phone's layout, where the two meet.
    for (const other of [900, width === 420 ? 1280 : 420]) {
      await page.viewport(other, 900);
      await shows(ids[2]);
      await besidePicture(tour.id);
    }
  });
});

// On a phone a longer text puts its picture lower; the booklet's picture is wide and short, in a flipped group.
test("the round buttons stand clear of, and halfway up, Features' pictures, and nothing scrolls sideways", async () => {
  await openMarketing("/features", { width: 320 });
  const [first] = content.groups;
  const helpers = content.groups.find((g) => g.sections.some((s) => s.id === "booklet"));
  if (!first || !helpers) throw new Error("no group");
  const length = (s: (typeof first.sections)[number]) => s.paragraphs.join("").length;
  const [short, long] = [...first.sections]
    .sort((a, b) => length(a) - length(b))
    .filter((_, i, all) => !i || i === all.length - 1);
  const beside = async (group: typeof first, view = "") => {
    switches(group.id)[group.sections.findIndex((s) => s.id === view)]?.click();
    await expect.poll(() => showing(group.id, []).exposed).toEqual([view]);
    await besidePicture(group.id);
    expect(scrollsSideways(), view).toBe(false);
    return steps(group.id)[0]?.parentElement?.style.top;
  };
  expect(await beside(first, short?.id)).not.toBe(await beside(first, long?.id));
  await beside(helpers, "booklet");
  await page.viewport(1280, 900);
  await beside(first, short?.id);
  await beside(helpers, "booklet");
});

test("under reduced motion a change is there at once", async () => {
  await motion("reduce");
  await openMarketing("/", { width: 1280 });
  const el = track(tour.id);
  await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[0]));
  switches(tour.id)[1]?.click();
  expect(el.scrollLeft).toBe(el.clientWidth);
});

// The Features page's layout, which the address opens.
test("the address opens a view by its own id or an old one, the same link again too; a single view has no switches or round buttons", async () => {
  const views: TourView[] = [
    { id: "a", label: "A", heading: "First", body: ["One."] },
    { id: "b", label: "B", heading: "Second", body: ["Two."] },
    { id: "c", label: "C", heading: "Third", body: ["Three."], alsoAt: ["old-c"] },
  ];
  const { screen } = await renderInRouter(
    <>
      <Link to="#old-c">Old</Link>
      <ProductTour id="many" heading="Many" intro="All of them." views={views} layout="features" anchors />
      <ProductTour
        id="one"
        heading="One"
        views={[{ id: "d", label: "D", heading: "Only", body: ["Four.", "Five."] }]}
        layout="features"
        flip
        anchors
      />
    </>,
    { url: "/#old-c" },
  );
  const shows = (view: string) => expect.poll(() => showing("many", views)).toEqual(only(view));
  await shows("c");
  for (const id of ["a", "b", "c", "old-c", "d"]) {
    expect(document.querySelectorAll(`#${id}`), id).toHaveLength(1);
  }
  for (const id of ["a", "b", "c", "d"])
    expect(document.getElementById(`${id}-heading`)?.tagName, id).toBe("H3");
  await userEvent.click(switches("many")[0] as HTMLElement);
  await shows("a");
  await screen.getByRole("link", { name: "Old" }).click();
  await shows("c");
  await userEvent.click(switches("many")[1] as HTMLElement);
  await shows("b");
  await screen.getByRole("link", { name: "Old" }).click();
  await shows("c");

  expect(switches("one")).toEqual([]);
  expect(steps("one")).toEqual([]);
  await expect.element(screen.getByText("Four. Five.")).toBeVisible();
  expect(panels("one").map((p) => p.ariaHidden)).toEqual(["false"]);
});
