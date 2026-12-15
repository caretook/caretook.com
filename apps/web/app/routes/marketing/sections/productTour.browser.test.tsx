import { renderToString } from "react-dom/server";
import { createRoutesStub, Link } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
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
const copies = (id: string) => [...section(id).querySelectorAll<HTMLElement>("[data-copy]")];
/** Scroll the track at once to a place, as a finger would: the views are from 0, so the copies at its ends are -1 and their count. */
const swipeTo = (id: string, place: number) => {
  const el = track(id);
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  el.scrollTo({ left: el.clientWidth * (place + 1), behavior: "instant" });
};
/**
 * A finger across most of an element, on to the next view (1) or back (-1),
 * then lifted. A lifted track slides on by the finger's speed, and one quick
 * enough passes two views, as on a phone. So each touch carries its own time,
 * a steady pace whatever the machine's, and is never sent before it.
 */
const swipe = async (el: HTMLElement, way: 1 | -1) => {
  // The browser takes points of the whole page; the test is in a frame of it.
  const frame = window.frameElement as HTMLElement;
  const [outer, box] = [frame.getBoundingClientRect(), el.getBoundingClientRect()];
  const scale = outer.width / frame.clientWidth;
  // Seconds on the real clock, as devtools takes them: the tests' `Date` is another day.
  const now = () => (performance.timeOrigin + performance.now()) / 1000;
  let at = now();
  const touch = (type: string, across?: number) =>
    devtools().send("Input.dispatchTouchEvent", {
      type,
      timestamp: at,
      touchPoints:
        across === undefined
          ? []
          : [
              {
                x: outer.left + (box.left + box.width * (0.5 - way * across)) * scale,
                y: outer.top + (box.top + box.height / 2) * scale,
              },
            ],
    });
  await touch("touchStart", -0.35);
  // A finger is down for a moment before it moves, while a slide under it goes on.
  at += 0.1;
  for (const across of [-0.25, -0.15, -0.05, 0.05, 0.15, 0.25, 0.35]) {
    while (now() < at) await new Promise(requestAnimationFrame);
    await touch("touchMove", across);
    at += 0.035;
  }
  await touch("touchEnd");
};
/** Where the track goes from now on, in widths of a view from its start: the copies are at 0 and one past the views. */
const route = (id: string) => {
  const el = track(id);
  const been = [el.scrollLeft / el.clientWidth];
  el.addEventListener("scroll", () => been.push(el.scrollLeft / el.clientWidth));
  return been;
};
/** The part of a route up to the unseen move from a copy to the real view; none if it made none. */
const untilMoved = (been: number[]) =>
  been.slice(0, been.findIndex((at, i) => Math.abs(at - (been[i + 1] ?? at)) > 2) + 1);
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
    };
  });
};
const besidePicture = (id: string) =>
  expect
    .poll(() => stepPlaces(id).filter(({ off, gap, inPage }) => off < 4 && gap >= 4 && gap < 8 && inPage))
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
    swipeTo(tour.id, 2);
    await shows(ids[2]);

    // Next, then Back, a view at a time, round the ends: the button keeps focus and neither is ever dimmed.
    const [back, next] = steps(tour.id) as [HTMLElement, HTMLElement];
    for (const button of [back, next]) expect(button.getAttribute("aria-controls")).toBe(el.id);
    for (const [button, at, over] of [
      [next, 3, 0],
      [next, 0, 1],
      [next, 1, 0],
      [back, 0, 0],
      [back, 3, -1],
      [back, 2, 0],
      [back, 1, 0],
      [back, 0, 0],
    ] as const) {
      const been = route(tour.id);
      await userEvent.click(button);
      expect(document.activeElement).toBe(button);
      await shows(ids[at]);
      expect(steps(tour.id).map((b) => b.ariaDisabled)).toEqual([null, null]);
      await besidePicture(tour.id);
      if (!over) continue;
      // It slid the way asked, on to the copy, and never back the long way.
      await expect
        .poll(() => untilMoved(been).filter((p) => p % 1).length, { message: "it slides" })
        .toBeGreaterThan(0);
      const way = untilMoved(been);
      expect(way, "one way").toEqual([...way].sort((a, b) => (a - b) * over));
    }
    // A finger's scroll on to a copy rests on the real view, and a press before it rests counts from that view.
    swipeTo(tour.id, -1);
    await shows(ids[3]);
    swipeTo(tour.id, 4);
    await shows(ids[0]);
    swipeTo(tour.id, -1);
    back.click();
    await shows(ids[2]);
    swipeTo(tour.id, 4);
    next.click();
    await shows(ids[1]);
    // Quick presses over the seam each count.
    back.click();
    back.click();
    await shows(ids[3]);
    back.click();
    await shows(ids[2]);
    next.click();
    next.click();
    await shows(ids[0]);
    buttons[3]?.click();
    await shows(ids[3]);
    const been = route(tour.id);
    next.click();
    next.click();
    await shows(ids[1]);
    expect(
      been.filter((at) => at > 2.1 && at < 3.9),
      "not back past the views between",
    ).toEqual([]);
    buttons[0]?.click();
    await shows(ids[0]);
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

  test("one live region is rendered, and a switch, Next and a swipe each change what it says", async () => {
    await openMarketing("/", { width });
    const regions = () =>
      [...section(tour.id).querySelectorAll<HTMLElement>("[aria-live=polite]")].filter((el) =>
        el.checkVisibility(),
      );
    const [region] = regions();
    // The phone's says only the view's name: its text is in its panel, right there.
    const says = async (at: number) => {
      const view = tour.views[at];
      await expect.poll(() => region?.textContent).toBe(width === 420 ? view?.label : view?.body.join(""));
      // The same element throughout: a new one would come in with its words and say nothing.
      expect(regions()).toEqual([region]);
    };
    await says(0);
    switches(tour.id)[2]?.click();
    await says(2);
    steps(tour.id)[1]?.click();
    await says(3);
    await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[3]));
    swipeTo(tour.id, 1);
    await says(1);
  });
});

// A real finger: its own scroll and snap slide, which an instant scroll and a pointer event don't have.
test("a second swipe over the seam, as the first still slides on to the copy, counts", async () => {
  await openMarketing("/", { width: 420 });
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  section(tour.id).scrollIntoView({ block: "center" });
  const el = track(tour.id);
  for (const [from, way, first, second] of [
    [3, 1, 0, 1],
    [0, -1, 3, 2],
  ] as const) {
    switches(tour.id)[from]?.click();
    await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[from]));
    const start = el.scrollLeft;
    // Most of the way to the copy, the finger gone and the snap slide still on.
    const settling = new Promise<void>((resolve) =>
      el.addEventListener("scroll", () => {
        if (Math.abs(el.scrollLeft - start) > el.clientWidth * 0.85) resolve();
      }),
    );
    await swipe(el, way);
    await settling;
    expect(switches(tour.id)[first]?.ariaPressed).toBe("true");
    await swipe(el, way);
    await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[second]));
  }
});

// Two more presses while the track has only begun to leave a view beside the last: it has no spot by the copied view yet.
test("three quick presses over the seam slide on from where the picture is, one way, and each counts", async () => {
  await openMarketing("/", { width: 420 });
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  const el = track(tour.id);
  const [back, next] = steps(tour.id) as [HTMLElement, HTMLElement];
  for (const [button, from, end, way] of [
    [next, 2, 1, 1],
    [back, 1, 2, -1],
  ] as const) {
    switches(tour.id)[from]?.click();
    await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[from]));
    // How far the script itself moves the track, as it's pressed and as it scrolls: a slide's own steps are the browser's.
    const moved: number[] = [];
    let before = el.scrollLeft;
    const starts = () => (before = el.scrollLeft);
    const ends = () => moved.push(Math.abs(el.scrollLeft - before) / el.clientWidth);
    const press = () => {
      starts();
      button.click();
      ends();
    };
    // Around the track's own listener: on the way down to it, then after it.
    window.addEventListener("scroll", starts, true);
    el.addEventListener("scroll", ends);
    const been = route(tour.id);
    // Its first step, however far that is on a slow machine.
    const sliding = new Promise((resolve) => el.addEventListener("scroll", resolve, { once: true }));
    press();
    await sliding;
    press();
    press();
    await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[end]));
    window.removeEventListener("scroll", starts, true);
    el.removeEventListener("scroll", ends);

    const lap = ids.length;
    expect(
      moved.filter((by) => by > 0.02 && Math.abs(by - lap) > 0.02),
      "only to the same picture",
    ).toEqual([]);
    const slid = been.slice(1).map((at, i) => {
      const by = (at - (been[i] ?? at)) * way;
      return by < -lap / 2 ? by + lap : by;
    });
    expect(
      slid.filter((by) => by < -0.02),
      "one way",
    ).toEqual([]);
  }
});

test("a trackpad's move on a copy puts the track on the real view at once, not only once it stops", async () => {
  const views: TourView[] = ["a", "b", "c"].map((id) => ({ id, label: id, heading: id, body: [id] }));
  // Its stop never comes, so only the trackpad can move it: a poll would move this clock on, hence the frames below.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await renderInRouter(<ProductTour id="pad" heading="Pad" views={views} layout="home" />);
  await expect.poll(() => copies("pad")).toHaveLength(2);
  const el = track("pad");
  const frame = () => new Promise(requestAnimationFrame);
  for (const [copy, view] of [
    [3, 0],
    [-1, 2],
  ] as const) {
    swipeTo("pad", copy);
    const rests = el.scrollLeft;
    for (let i = 0; i < 3; i++) await frame();
    expect(showing("pad", views).pressed).toEqual([views[view]?.id]);
    expect(el.scrollLeft, "on the copy").toBe(rests);
    el.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    await frame();
    expect(el.scrollLeft).toBe(el.clientWidth * (view + 1));
  }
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
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  const [first, second] = panels(tour.id);
  const left = (panel?: HTMLElement) =>
    (panel?.getBoundingClientRect().left ?? NaN) - el.getBoundingClientRect().left;
  switches(tour.id)[1]?.click();
  expect(left(second)).toBe(0);
  switches(tour.id)[3]?.click();
  steps(tour.id)[1]?.click();
  expect(left(first), "round the end too").toBe(0);
});

test("the first HTML holds each view once; the script adds a copy at each end, hidden, and the first view still shows", async () => {
  const Page = createRoutesStub([
    {
      path: "/",
      Component: () => <ProductTour id={tour.id} heading="Tour" views={tour.views} layout="home" />,
    },
  ]);
  const html = new DOMParser().parseFromString(renderToString(<Page />), "text/html");
  expect([...html.querySelectorAll<HTMLElement>("[data-view]")].map((p) => p.dataset.view)).toEqual(ids);
  expect(html.querySelectorAll("[data-track] > *")).toHaveLength(ids.length);

  await openMarketing("/", { width: 420 });
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  await expect.poll(() => showing(tour.id, tour.views)).toEqual(only(ids[0]));
  const around = [...track(tour.id).children];
  expect([around.at(0), around.at(-1)]).toEqual(copies(tour.id));
  for (const [i, copy] of copies(tour.id).entries()) {
    expect(copy.querySelector("img")?.alt).toBe(tour.views.at(i - 1)?.image.alt);
    expect([copy.inert, copy.ariaHidden]).toEqual([true, "true"]);
    expect(copy.id || copy.querySelector("[id], h1, h2, h3, h4, h5, h6")).toBeNull();
  }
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
  expect(copies("one")).toEqual([]);
  await expect.element(screen.getByText("Four. Five.")).toBeVisible();
  expect(panels("one").map((p) => p.ariaHidden)).toEqual(["false"]);
});
