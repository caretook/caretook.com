import type { FunctionComponent } from "react";

import { useLayoutEffect } from "react";
import { Link, useFetcher, useLocation } from "react-router";
import { afterAll, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP } from "../../../../test/fixtures";
import { FrameAnnouncement, FrameHeader, FramePage, FrameServices } from "./FrameBody";
import { JotButton } from "./JotButton";
import { SectionNav, TabBar } from "./SectionNav";

// The /app frame's body parts render again only when what they show changes.
// React Router renders the frame again with nothing it shows changed: for a
// fetcher's state, and (in the app, through `HydratedRouter`) an urgent render
// with its old state on every navigation. A fetcher stands in for both here:
// the page under the frame renders again, the frame's parts don't. Each part
// is counted at its own render, through a counting wrapper put in its `memo`
// (and taken out after), as frameRenders.browser.test.tsx counts.

const renders = {
  header: 0,
  announcement: 0,
  page: 0,
  services: 0,
  sections: 0,
  tabBar: 0,
  jot: 0,
  /** The screen under the frame (not memoized): it shows the router did render. */
  screen: 0,
};
type Part = Exclude<keyof typeof renders, "screen">;

type Memoized = { type: FunctionComponent<never> };

/** Count `memoized`'s renders under `key`; returns the undoing. Fails on a component that isn't `memo`. */
const counted = (memoized: object, key: Part) => {
  const memo = memoized as Memoized;
  const inner = memo.type as (props: object) => ReturnType<FunctionComponent>;
  if (typeof inner !== "function") throw new Error(`${key} isn't memoized`);
  memo.type = (props: object) => {
    renders[key] += 1;
    return inner(props);
  };
  return () => void (memo.type = inner);
};
const uncount = [
  counted(FrameHeader, "header"),
  counted(FrameAnnouncement, "announcement"),
  counted(FramePage, "page"),
  counted(FrameServices, "services"),
  counted(SectionNav, "sections"),
  counted(TabBar, "tabBar"),
  counted(JotButton, "jot"),
];
afterAll(() => uncount.forEach((undo) => undo()));

const reset = () => {
  for (const key of Object.keys(renders) as (keyof typeof renders)[]) renders[key] = 0;
};

/** A screen with a fetcher that loads its own route again, and a link to another section. */
function Screen() {
  // Each of its commits.
  useLayoutEffect(() => {
    renders.screen += 1;
  });
  const fetcher = useFetcher<{ loads: number }>();
  const { pathname } = useLocation();
  return (
    <main>
      <button type="button" onClick={() => void fetcher.load(pathname)}>
        Fictional refresh
      </button>
      <p data-loads={fetcher.data?.loads ?? ""} />
      <Link to={appUrls.providers(TEST_GROUP.id)}>Fictional providers link</Link>
    </main>
  );
}

let loads = 0;
const SCREEN = {
  path: "/app/groups/:groupId/*",
  id: "screen",
  module: { default: Screen, clientLoader: () => ({ loads: ++loads }) },
};

const open = async () => {
  const d = await renderWithDevice({ route: SCREEN, url: appUrls.timeline(TEST_GROUP.id), frame: true });
  reset();
  return d;
};

describe("the frame's body parts", () => {
  test("a render of the frame with the same location, group and user renders none of them", async () => {
    const d = await open();
    await userEvent.click(page.getByRole("button", { name: "Fictional refresh" }));
    await expect.poll(() => document.querySelector(`[data-loads="${loads}"]`)).not.toBeNull();
    await d.settle();
    // The router did render the route tree again (the fetcher's loading, then its data).
    expect(renders.screen).toBeGreaterThan(0);
    expect(renders).toMatchObject({
      header: 0,
      announcement: 0,
      page: 0,
      services: 0,
      sections: 0,
      tabBar: 0,
      jot: 0,
    });
  });

  test("a navigation renders the parts that show the location, and not the others", async () => {
    const d = await open();
    await userEvent.click(page.getByRole("link", { name: "Fictional providers link" }));
    await expect.poll(() => d.location()).toBe(appUrls.providers(TEST_GROUP.id));
    await d.settle();
    expect(renders.header).toBeGreaterThan(0);
    expect(renders.sections).toBeGreaterThan(0);
    expect(renders.tabBar).toBeGreaterThan(0);
    expect(renders.announcement).toBeGreaterThan(0);
    expect(renders).toMatchObject({ page: 0, services: 0 });
  });
});
