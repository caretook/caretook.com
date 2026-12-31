import { createRoutesStub } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../test/found";
import { homeContent } from "./content";
import { JotFilm } from "./JotFilm";

const FILM = { 720: "/made-up-film-720.mp4", 1080: "/made-up-film-1080.mp4" };
const { film: words } = homeContent.jot;

const open = (film: typeof FILM | null) => {
  const Page = createRoutesStub([{ path: "/", Component: () => <JotFilm content={words} film={film} /> }]);
  return render(<Page />);
};
const player = () => document.querySelector("video");
const asked = () =>
  performance.getEntriesByType("resource").filter(({ name }) => name.includes("made-up-film")).length;

afterEach(() => void vi.restoreAllMocks());

test("nothing of the film loads or plays until it is asked for; the press starts it and hands the keyboard to the player", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  await open(FILM);
  const button = page.getByRole("button", { name: words.play });
  await expect.element(button).toBeVisible();
  const video = await found(player);
  await expect.poll(() => video.networkState).not.toBe(HTMLMediaElement.NETWORK_LOADING);
  expect([video.preload, video.autoplay, video.controls, asked()]).toEqual(["none", false, false, 0]);
  expect(play).not.toHaveBeenCalled();

  await userEvent.click(button);
  expect(play).toHaveBeenCalledOnce();
  await expect.element(button).not.toBeInTheDocument();
  expect(video.controls).toBe(true);
  expect(document.activeElement).toBe(video);
});

// The circle is drawn in the still, so its place is a share of the picture: it ends at 62.4% of the height.
test.each([288, 440])("on a still %i px wide, Play is centered under the jot circle", async (width) => {
  const { container } = await open(FILM);
  container.style.width = `${width}px`;
  const still = (await found(player)).getBoundingClientRect();
  const label = await found(() => container.querySelector("button > span"));
  const play = label.getBoundingClientRect();
  expect(Math.abs(play.left + play.right - still.left - still.right)).toBeLessThan(2);
  expect(play.top).toBeGreaterThan(still.top + still.height * 0.624 + 4);
  expect(play.bottom).toBeLessThan(still.bottom - 16);
  // The whole still starts the film.
  const button = await found(() => container.querySelector("button"));
  expect(button.getBoundingClientRect().height).toBeCloseTo(still.height, 0);
});

test("with no film uploaded, its still stands alone, with nothing to press", async () => {
  await open(null);
  await expect.element(page.getByRole("img", { name: words.stillAlt })).toBeVisible();
  expect(player()).toBeNull();
  expect(document.querySelector("button, summary")).toBeNull();
});
