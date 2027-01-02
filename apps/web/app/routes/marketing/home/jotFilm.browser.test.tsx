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

afterEach(() => {
  vi.restoreAllMocks();
  // What `offer` put over the browser's own.
  for (const key of ["share", "canShare", "clipboard"] as const) Reflect.deleteProperty(navigator, key);
});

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
  await page.viewport(500, 900);
  const { container } = await open(FILM);
  container.style.width = `${width}px`;
  const still = (await found(player)).getBoundingClientRect();
  const label = await found(() => container.querySelector("button"));
  const play = label.getBoundingClientRect();
  expect(Math.abs(play.left + play.right - still.left - still.right)).toBeLessThan(2);
  expect(play.top).toBeGreaterThan(still.top + still.height * 0.624 + 4);
  expect(play.bottom).toBeLessThan(still.bottom - 16);
  // The whole still starts the film, and nothing past it does.
  const pressed = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("button") === label;
  const middle = still.left + still.width / 2;
  expect(pressed(middle, still.top + 4)).toBe(true);
  expect(pressed(middle, still.bottom - 4)).toBe(true);
  expect(pressed(still.left + 4, still.top + still.height / 2)).toBe(true);
  expect(pressed(still.right - 4, still.top + still.height / 2)).toBe(true);
  expect(pressed(middle, still.bottom + 8)).toBe(false);
});

test("it starts muted; the sound button turns the sound on and off, and follows the player's own control", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  await open(FILM);
  const on = page.getByRole("button", { name: words.sound.on });
  const off = page.getByRole("button", { name: words.sound.off });
  await expect.element(on).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: words.play }));
  const video = await found(player);
  expect(video.muted).toBe(true);

  await userEvent.click(on);
  await expect.element(off).toBeVisible();
  expect(video.muted).toBe(false);
  await userEvent.click(off);
  await expect.element(on).toBeVisible();
  expect(video.muted).toBe(true);

  video.muted = false;
  await expect.element(off).toBeVisible();
  // The player's slider drawn down to nothing is silence too, and one press brings the sound back.
  video.volume = 0;
  await userEvent.click(on);
  await expect.element(off).toBeVisible();
  expect([video.muted, video.volume]).toEqual([false, 1]);
});

test("the film's words are out of sight but not out of reach: shown on focus, and for as long as they are open", async () => {
  await open(FILM);
  const heading = page.getByText(words.story.heading);
  const summary = await found(() => document.querySelector("summary"));
  const story = await found(() => document.querySelector("details"));
  const inSight = () => story.getBoundingClientRect().height >= 44;
  // In the accessibility tree: neither `display: none`, `visibility: hidden` nor `aria-hidden`.
  await expect.element(heading).toBeInTheDocument();
  expect(summary.checkVisibility({ visibilityProperty: true })).toBe(true);
  expect(summary.closest("[aria-hidden], [inert]")).toBeNull();
  expect(inSight()).toBe(false);

  // Past Play and Share.
  for (let stop = 0; stop < 3; stop++) await userEvent.tab();
  expect(document.activeElement).toBe(summary);
  expect(inSight()).toBe(true);
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText(words.story.body[0] ?? "")).toBeVisible();
  summary.blur();
  expect(inSight()).toBe(true);
  summary.click();
  await expect.poll(inSight).toBe(false);
});

/** What the browser offers to share with, for one test. */
const offer = (own: Partial<Record<"share" | "canShare" | "clipboard", unknown>>) => {
  for (const key of ["share", "canShare", "clipboard"] as const)
    Object.defineProperty(navigator, key, { value: own[key], configurable: true });
};
const PAGE = () => `${location.origin}/video`;
const shareButton = () => page.getByRole("button", { name: words.share.label, exact: true });

test("Share hands the share sheet the video page's own address, and says nothing when it is dismissed", async () => {
  const share = vi.fn().mockRejectedValue(new DOMException("dismissed", "AbortError"));
  const writeText = vi.fn().mockResolvedValue(undefined);
  offer({ share, clipboard: { writeText } });
  await open(FILM);
  await userEvent.click(shareButton());
  expect(share).toHaveBeenCalledExactlyOnceWith({ title: words.label, url: PAGE() });
  await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
  expect(writeText).not.toHaveBeenCalled();
});

test("with no share sheet, Share copies the address and says so for a moment, aloud too", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  offer({ clipboard: { writeText } });
  await open(FILM);
  await userEvent.click(shareButton());
  expect(writeText).toHaveBeenCalledExactlyOnceWith(PAGE());
  await expect.element(page.getByRole("button", { name: words.share.copied })).toBeVisible();
  await expect.element(page.getByRole("status")).toHaveTextContent(words.share.copied);
  await expect.element(shareButton()).toBeVisible();
  await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
});

test("a second copy while the first still shows is said again", async () => {
  offer({ clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  await open(FILM);
  await userEvent.click(shareButton());
  const status = page.getByRole("status");
  await expect.element(status).toHaveTextContent(words.share.copied);
  const said: string[] = [];
  const watch = new MutationObserver(() => said.push(status.element().textContent));
  watch.observe(status.element(), { childList: true, characterData: true, subtree: true });
  await userEvent.click(page.getByRole("button", { name: words.share.copied }));
  await expect.poll(() => said.at(-1)).toBe(words.share.copied);
  watch.disconnect();
  expect(said).toContain("");
});

test("where the copy is refused, the address is shown to copy by hand", async () => {
  offer({ clipboard: { writeText: vi.fn().mockRejectedValue(new DOMException("no", "NotAllowedError")) } });
  await open(FILM);
  await userEvent.click(shareButton());
  await expect.element(page.getByText(PAGE())).toBeVisible();
});

test("with no film uploaded, its still stands alone, with nothing to press", async () => {
  await open(null);
  await expect.element(page.getByRole("img", { name: words.stillAlt })).toBeVisible();
  expect(player()).toBeNull();
  expect(document.querySelector("button, summary")).toBeNull();
});
