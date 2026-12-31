import type { Unlisten } from "./platform";

import { useCallback, useEffect, useRef } from "react";
import { NavigationType, useLocation, useNavigate, useNavigationType } from "react-router";
import { closeTopLayer } from "~/components/ui";
import { GROUP_SECTIONS, isTabTap, TAB_TAP } from "../app-shell/groupSections";
import { GROUP_LIST_PARAM } from "../app-shell/urls";
import { HOME } from "../core/urls";
import { nativePlatform } from "./platform";

// Android's Back, its button and its edge swipe alike. The App plugin takes the press whether or not
// anyone listens, so what it does is all here: close the top layer, else leave the page.

const plain = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

/** The groups list and sign-in leave the app, whatever is behind them. */
const isDoor = (path: string) => path === "/" || path === HOME || path === "/sign-in";

/** A section's own page, the one its tab opens. */
function isTabPage(path: string): boolean {
  const group = /^\/app\/groups\/([^/]+)/.exec(path)?.[1];
  return !!group && GROUP_SECTIONS.some((section) => section.path(decodeURIComponent(group)) === path);
}

/** A page shown, as Back needs to know it: `byTab` when its tab, or a page's own way back, opened it. */
export type Shown = { pathname: string; search: string; byTab: boolean };

/**
 * How many steps behind `index` the page to go back to is, if the app has shown it: the one before,
 * else past each that sent the person on (`sentOn`), and past this same page beyond those (or, `bounced`,
 * at once: one of them became this page).
 */
export function stepsBehind(
  shown: ReadonlyMap<number, Shown>,
  index: number,
  sentOn: ReadonlySet<number>,
  bounced = false,
) {
  const page = shown.get(index);
  let at = index - 1;
  for (let one = shown.get(at); one; one = shown.get(--at)) {
    const same = (bounced || at < index - 1) && one.pathname === page?.pathname && one.search === page.search;
    if (!sentOn.has(at) && !same) return index - at;
  }
  return 0;
}

/**
 * Whether going back from `path` to the page behind gets there. `/app` sends on to the last group and
 * sign-in to where the person was going, a new group's form is done with, and so is setup once it
 * ended on the Timeline. (`isBounce` catches a page that sends on for a reason of its own.)
 */
function staysOpen({ pathname, search }: Shown, path: string): boolean {
  const behind = plain(pathname);
  if (behind === HOME) return new URLSearchParams(search).has(GROUP_LIST_PARAM);
  if (!behind.startsWith(`${HOME}/`) || behind === `${HOME}/groups/new`) return false;
  return !(isTabPage(path) && /^\/app\/groups\/[^/]+\/setup(\/|$)/.test(behind));
}

/** Whether a step back from `from` to `to` ended on `from` again: `to` sent the person on. */
export const isBounce = (from: Shown, to: Shown, landed: Omit<Shown, "byTab">): boolean =>
  landed.pathname === from.pathname && (landed.pathname !== to.pathname || landed.search !== to.search);

/** Where a press with no layer open goes: out of the app, a step back, or to the page this one belongs to. */
export type BackStep = "background" | "history" | { to: string };

/**
 * `behind` is the page before this one, if the app has shown it since it started. Tabs are never
 * retraced, so a page its tab opened leaves the app; one a link opened goes back to the page with
 * the link. With no page to go back to it is this one's own Back link's page (`parent`).
 */
export function backStep(page: Shown, behind: Shown | undefined, parent: string | null): BackStep {
  const path = plain(page.pathname);
  if (isDoor(path)) return "background";
  // Signed out (a new password, an invite): the page before is as good as any.
  if (!path.startsWith(`${HOME}/`)) return behind ? "history" : "background";
  const tab = isTabPage(path);
  if (behind && staysOpen(behind, path) && !(tab && page.byTab)) return "history";
  if (parent) return { to: parent };
  return tab ? "background" : { to: HOME };
}

/** `fn` at each press or edge swipe of Android's Back. Nothing elsewhere: an iPhone has its own swipe. */
export function onBack(fn: () => void): Unlisten {
  if (nativePlatform() !== "android") return () => {};
  let removed = false;
  let remove = () => {};
  import("@capacitor/app").then(
    async ({ App }) => {
      const handle = await App.addListener("backButton", fn);
      if (removed) void handle.remove();
      else remove = () => void handle.remove();
    },
    (e: unknown) => console.error("Couldn't listen to Back", e),
  );
  return () => {
    removed = true;
    remove();
  };
}

const toBackground = async () => (await import("@capacitor/app")).App.minimizeApp();

/** The names popup over a note's text: the editor closes it, as at Escape. */
function closeMentions(): boolean {
  if (!document.querySelector("[data-mention-popup]")) return false;
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }),
  );
  return true;
}

/** React Router's count of this page in the app's history. */
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

export function useBackButton() {
  const navigate = useNavigate();
  const location = useLocation();
  const how = useNavigationType();
  // The pages shown since the app started, by their place in its history.
  const shown = useRef(new Map<number, Shown>());
  /** The places in it that sent the last step back on again. */
  const sentOn = useRef(new Set<number>());
  const steppedBack = useRef<{ from: Shown; to: Shown; at: number }>(undefined);
  /** Leave the page shown, as `backStep` says. */
  const leave = useCallback(
    (bounced = false) => {
      const index = historyIndex();
      const page = shown.current.get(index);
      if (!page) return void toBackground();
      const parent = document.querySelector("[data-page-back]")?.getAttribute("href") ?? null;
      // None behind: 0 steps, which is no page to go back to.
      const steps = stepsBehind(shown.current, index, sentOn.current, bounced);
      const behind = steps > 0 ? shown.current.get(index - steps) : undefined;
      const step = backStep(page, behind, parent);
      if (step === "background") void toBackground();
      else if (step === "history") {
        if (behind) steppedBack.current = { from: page, to: behind, at: index - steps };
        void navigate(-steps);
      }
      // In place of this page: Back from there must not come here again.
      else void navigate(step.to, { replace: true, state: TAB_TAP });
    },
    [navigate],
  );
  useEffect(() => {
    const { pathname, search } = location;
    const index = historyIndex();
    const before = shown.current.get(index);
    // A filter put in the same page's address keeps how the page was opened.
    const byTab =
      isTabTap(location.state) ||
      (how !== NavigationType.Push && before?.pathname === pathname && before.byTab);
    shown.current.set(index, { pathname, search, byTab });
    const step = steppedBack.current;
    steppedBack.current = undefined;
    sentOn.current.delete(index);
    // Sent on to where it began: the same press goes on, past the page that did it.
    if (!step || !isBounce(step.from, step.to, { pathname, search })) return;
    if (step.at !== index) sentOn.current.add(step.at);
    leave(true);
  }, [location, how, leave]);
  useEffect(
    () =>
      onBack(() => {
        if (!closeMentions() && !closeTopLayer()) leave();
      }),
    [leave],
  );
}
