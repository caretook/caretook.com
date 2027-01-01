import { renderToString } from "react-dom/server";
import { createRoutesStub, Link } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../../test/device";
import { found } from "../../../../test/found";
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
const last = ids.length - 1;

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
 * a steady pace whatever the machine's and well under that, and is never sent
 * before it.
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
    at += 0.05;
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

const shows = (view: string | undefined) =>
  expect.poll(() => showing(tour.id, tour.views)).toEqual(only(view));
/** Press a round button: it keeps focus, its view shows, and neither button is dimmed. */
const pressAndStay = async (button: HTMLElement | undefined, view: string | undefined) => {
  if (!button) throw new Error("no round button");
  await userEvent.click(button);
  expect(document.activeElement).toBe(button);
  await shows(view);
  expect(steps(tour.id).map((b) => b.ariaDisabled)).toEqual([null, null]);
};

describe.each([420, 1280])("home's tour at %i", (width) => {
  test("every view is in the page; a click slides to its view, and the round buttons, a scroll and a new width each end on one; one live region is rendered, and a switch, Next and a swipe each change what it says", async () => {
    await openMarketing("/", { width });
    await shows(ids[0]);
    expect(panels(tour.id).map((p) => p.dataset.view)).toEqual(ids);
    panels(tour.id).forEach((panel, i) => {
      expect(panel.textContent).toContain(tour.views[i]?.body[0]);
      expect(panel.querySelector("img")?.alt).toBe(tour.views[i]?.image.alt);
    });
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
    await userEvent.click(switches(tour.id)[1] as HTMLElement);
    await shows(ids[1]);
    el.removeEventListener("scroll", watch);
    expect(moving, "it slides to a neighbour").toBeGreaterThan(0);
    expect(strays, "no picture outside the track").toEqual([]);
    // The picture was measured during that slide.
    await besidePicture(tour.id);

    // Beside every view's picture, round both ends; how they slide is the next test's.
    await motion("reduce");
    const [back, next] = steps(tour.id);
    for (const button of [back, next]) expect(button?.getAttribute("aria-controls")).toBe(el.id);
    for (const [button, at] of [
      [next, 2],
      [next, 3],
      [next, last],
      [next, 0],
      [back, last],
    ] as const) {
      await pressAndStay(button, ids[at]);
      await besidePicture(tour.id);
    }

    // One live region, the same element throughout (a new one would come in with its words and say nothing).
    const regions = () =>
      [...section(tour.id).querySelectorAll<HTMLElement>("[aria-live=polite]")].filter((el) =>
        el.checkVisibility(),
      );
    const [region] = regions();
    // The phone's says only the view's name: its text is in its panel, right there.
    const says = async (at: number) => {
      const view = tour.views[at];
      await expect.poll(() => region?.textContent).toBe(width === 420 ? view?.label : view?.body.join(""));
      expect(regions()).toEqual([region]);
    };
    await says(last);
    switches(tour.id)[2]?.click();
    await says(2);
    steps(tour.id)[1]?.click();
    await says(3);
    await shows(ids[3]);
    await motion("no-preference");
    // A swipe: a finger on the track, then its scroll.
    swipeTo(tour.id, 1);
    await shows(ids[1]);
    await says(1);
    swipeTo(tour.id, 2);
    await shows(ids[2]);
    expect(window.scrollY, "the page stays").toBe(scrollY);
    expect(scrollsSideways(), "no sideways scroll").toBe(false);

    // 900 px is the last width of the phone's layout, where the two meet; the way across is proven once, from the phone.
    for (const other of width === 420 ? [900, 1280] : []) {
      await page.viewport(other, 900);
      await shows(ids[2]);
      await besidePicture(tour.id);
    }
  });
});

// Real slides, at one width: a place on the track is counted in its widths, whatever they are.
test("a press over the seam slides on, one way; a press from a copy counts, and so does a switch pressed during a slide", async () => {
  await openMarketing("/", { width: 1280 });
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  section(tour.id).scrollIntoView({ block: "center" });
  const { scrollY } = window;
  const el = track(tour.id);
  const buttons = switches(tour.id);
  const [back, next] = steps(tour.id) as [HTMLElement, HTMLElement];
  buttons[last]?.click();
  await shows(ids[last]);
  for (const [button, at, over] of [
    [next, 0, 1],
    [back, last, -1],
  ] as const) {
    const been = route(tour.id);
    await pressAndStay(button, ids[at]);
    // It slid the way asked, on to the copy, and never back the long way.
    await expect
      .poll(() => untilMoved(been).filter((p) => p % 1).length, { message: "it slides" })
      .toBeGreaterThan(0);
    const way = untilMoved(been);
    expect(way, "one way").toEqual([...way].sort((a, b) => (a - b) * over));
  }
  // A finger's scroll on to a copy rests on the real view, and a press before it rests counts from that view.
  swipeTo(tour.id, ids.length);
  await shows(ids[0]);
  swipeTo(tour.id, -1);
  await shows(ids[last]);
  swipeTo(tour.id, ids.length);
  next.click();
  await shows(ids[1]);
  swipeTo(tour.id, -1);
  back.click();
  await shows(ids[last - 1]);
  // A switch far from where a slide is going, pressed during it, still ends on its view.
  buttons[2]?.click();
  await shows(ids[2]);
  next.click();
  await expect.poll(() => el.scrollLeft % el.clientWidth).toBeGreaterThan(0);
  buttons[0]?.click();
  await shows(ids[0]);
  expect(window.scrollY, "the page stays").toBe(scrollY);
});

// A real finger: its own scroll and snap slide, which an instant scroll and a pointer event don't have.
test("a second swipe over the seam, as the first still slides on to the copy, counts; three quick presses over the seam slide on from where the picture is, one way, and each counts", async () => {
  await openMarketing("/", { width: 420 });
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  section(tour.id).scrollIntoView({ block: "center" });
  const el = track(tour.id);
  // One way: the presses below count both ways over the seam.
  const [from, way, first, second] = [last, 1, 0, 1] as const;
  switches(tour.id)[from]?.click();
  await shows(ids[from]);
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
  await shows(ids[second]);

  // Two more presses while the track has only begun to leave a view beside the last: it has no spot by the copied view yet.
  const [back, next] = steps(tour.id) as [HTMLElement, HTMLElement];
  for (const [button, from, end, way] of [
    [next, last - 1, 1, 1],
    [back, 1, last - 1, -1],
  ] as const) {
    switches(tour.id)[from]?.click();
    await shows(ids[from]);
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
    await shows(ids[end]);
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

test("a slide that pauses on a slow machine, as long as a stop, still ends on its view", async () => {
  const views: TourView[] = ["a", "b", "c"].map((id) => ({ id, label: id, heading: id, body: [id] }));
  await renderInRouter(<ProductTour id="slow" heading="Slow" views={views} layout="home" />);
  await expect.poll(() => copies("slow")).toHaveLength(2);
  const el = track("slow");
  for (const at of [1, 0, 1, 0]) {
    let stalled = false;
    const stall = () => {
      if (stalled || !(el.scrollLeft % el.clientWidth)) return;
      stalled = true;
      const until = performance.now() + 300;
      while (performance.now() < until);
    };
    el.addEventListener("scroll", stall);
    switches("slow")[at]?.click();
    await expect.poll(() => stalled, { message: "paused part of the way" }).toBe(true);
    await expect.poll(() => showing("slow", views)).toEqual(only(views[at]?.id));
    el.removeEventListener("scroll", stall);
  }
});

test("a track that never reaches the place asked for is moved a few times, then left alone", async () => {
  const views: TourView[] = ["a", "b", "c"].map((id) => ({ id, label: id, heading: id, body: [id] }));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    await renderInRouter(<ProductTour id="stuck" heading="Stuck" views={views} layout="home" />);
    await expect.poll(() => copies("stuck")).toHaveLength(2);
    const moves = vi.spyOn(track("stuck"), "scrollTo").mockImplementation(() => undefined);
    switches("stuck")[1]?.click();
    await expect.poll(() => warn.mock.calls.length, { timeout: 10_000 }).toBe(1);
    // The press's own move, then three more.
    expect(moves).toHaveBeenCalledTimes(4);
  } finally {
    warn.mockRestore();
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
  const first = content.groups.find((g) => g.id === "planning");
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

// A near-square picture is wider than a phone's, so it leaves the buttons the least room.
test.each(["home", "features"] as const)(
  "the round buttons stand clear of a near-square picture on %s's look, and nothing scrolls sideways",
  async (layout) => {
    await page.viewport(320, 900);
    const image = { name: "easy-list", alt: "A list" } as const;
    const views: TourView[] = ["a", "b"].map((id) => ({ id, label: id, body: [id], image }));
    await renderInRouter(<ProductTour id="pairs" heading="Pairs" views={views} layout={layout} />);
    for (const width of [320, 1280]) {
      await page.viewport(width, 900);
      await besidePicture("pairs");
      expect(scrollsSideways(), `at ${width}`).toBe(false);
    }
  },
);

test("Features' switches fade at the row's edge only where they don't fit, and a row that fits stays still", async () => {
  await openMarketing("/features", { width: 320 });
  const row = await found(() => document.querySelector<HTMLElement>('#easy-entry [role="group"]'));
  await expect.poll(() => row.hasAttribute("data-overflows")).toBe(true);
  expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
  await page.viewport(420, 900);
  await expect.poll(() => row.hasAttribute("data-overflows")).toBe(false);
  expect(row.scrollWidth).toBe(row.clientWidth);
});

test("the pressed switch's underline, the app tabs' own, slides from the switch pressed before; under reduced motion a change is there at once", async () => {
  await openMarketing("/", { width: 1280 });
  await shows(ids[0]);
  const underline = () => section(tour.id).querySelectorAll<HTMLElement>("[data-tab-pill]");
  expect(underline()).toHaveLength(1);
  const from = underline()[0]!.getBoundingClientRect();
  switches(tour.id)[2]?.click();
  await expect.poll(() => switches(tour.id)[2]?.querySelector("[data-tab-pill]")).toBeTruthy();
  const pill = underline()[0]!;
  expect(underline()).toHaveLength(1);
  expect(getComputedStyle(pill).animationName).toBe("tab-pill");
  // A busy run can find the slide already over; while it runs, frozen at its start it stands under the switch pressed before.
  const [slide] = pill.getAnimations();
  if (slide) {
    slide.pause();
    slide.currentTime = 0;
    expect(Math.abs(pill.getBoundingClientRect().left - from.left)).toBeLessThan(1.5);
    expect(Math.abs(pill.getBoundingClientRect().width - from.width)).toBeLessThan(1.5);
    slide.finish();
  }
  const to = switches(tour.id)[2]!.getBoundingClientRect();
  expect(pill.getBoundingClientRect().left).toBeCloseTo(to.left, 0);
  expect(pill.getBoundingClientRect().width).toBeCloseTo(to.width, 0);

  await motion("reduce");
  const el = track(tour.id);
  await expect.poll(() => copies(tour.id)).toHaveLength(2);
  const [first, second] = panels(tour.id);
  const left = (panel?: HTMLElement) =>
    (panel?.getBoundingClientRect().left ?? NaN) - el.getBoundingClientRect().left;
  switches(tour.id)[1]?.click();
  expect(left(second)).toBe(0);
  const reducedPill = await found(() => switches(tour.id)[1]?.querySelector<HTMLElement>("[data-tab-pill]"));
  expect(getComputedStyle(reducedPill).animationName).toBe("none");
  switches(tour.id)[last]?.click();
  steps(tour.id)[1]?.click();
  expect(left(first), "round the end too").toBe(0);
});

test("the first HTML holds each view once; the script adds a copy at each end, hidden, and the first view still shows; the switches' keys move the focus and the view, round the ends, and the page stays", async () => {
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
  await shows(ids[0]);
  const around = [...track(tour.id).children];
  expect([around.at(0), around.at(-1)]).toEqual(copies(tour.id));
  for (const [i, copy] of copies(tour.id).entries()) {
    expect(copy.querySelector("img")?.alt).toBe(tour.views.at(i - 1)?.image.alt);
    expect([copy.inert, copy.ariaHidden]).toEqual([true, "true"]);
    expect(copy.id || copy.querySelector("[id], h1, h2, h3, h4, h5, h6")).toBeNull();
  }

  await motion("reduce");
  section(tour.id).scrollIntoView({ block: "center" });
  const { scrollY } = window;
  const buttons = switches(tour.id);
  buttons[0]?.focus({ preventScroll: true });
  for (const [key, at] of [
    ["End", last],
    ["End", last],
    ["ArrowRight", 0],
    ["Home", 0],
    ["ArrowLeft", last],
    ["ArrowLeft", last - 1],
    ["Home", 0],
    ["ArrowRight", 1],
  ] as const) {
    await userEvent.keyboard(`{${key}}`);
    expect(document.activeElement, key).toBe(buttons[at]);
    await shows(ids[at]);
  }
  expect(window.scrollY).toBe(scrollY);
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
