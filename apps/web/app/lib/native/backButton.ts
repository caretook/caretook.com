import type { Unlisten } from "./platform";

import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { closeTopLayer } from "~/components/ui";
import { GROUP_SECTIONS, isTabTap } from "../app-shell/groupSections";
import { HOME } from "../core/urls";
import { nativePlatform } from "./platform";

// Android's Back, its button and its edge swipe alike. The App plugin takes the press whether or not
// anyone listens, so what it does is all here: close the top layer, else leave the page.

const plain = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

/** The groups list and sign-in: what is behind them is a sign-in or a page that needs one. */
const isDoor = (path: string) => path === "/" || path === HOME || path === "/sign-in";

/** A section's own page, the one its tab opens. */
export function isTabPage(pathname: string): boolean {
  const path = plain(pathname);
  const group = /^\/app\/groups\/([^/]+)/.exec(path)?.[1];
  return !!group && GROUP_SECTIONS.some((section) => section.path(decodeURIComponent(group)) === path);
}

/** Where a press with no layer open goes: out of the app, a step back, or to the page this one belongs to. */
export type BackStep = "background" | "history" | { to: string };

/**
 * `index` is this page's place in the app's own history, `first` the page the app started on and
 * `tab` the last one a tab opened. Tabs are never retraced, so a tab's page leaves the app; one a
 * link opened goes back to the page with the link. A page a link or a notification started the app
 * on has nothing behind it, so it goes to its own Back link's page (`parent`).
 */
export function backStep({
  pathname,
  index,
  first,
  tab,
  parent,
}: {
  pathname: string;
  index: number;
  first: number;
  tab: number;
  parent: string | null;
}): BackStep {
  if (isDoor(plain(pathname))) return "background";
  const tabPage = isTabPage(pathname);
  if (index > (tabPage ? Math.max(first, tab) : first)) return "history";
  if (parent) return { to: parent };
  return !tabPage && pathname.startsWith(`${HOME}/`) ? { to: HOME } : "background";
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
  const first = useRef<number>(undefined);
  const tab = useRef(0);
  useEffect(() => {
    first.current ??= historyIndex();
    if (isTabTap(location.state)) tab.current = historyIndex();
  }, [location]);
  useEffect(
    () =>
      onBack(() => {
        if (closeMentions() || closeTopLayer()) return;
        const step = backStep({
          pathname: window.location.pathname,
          index: historyIndex(),
          first: first.current ?? 0,
          tab: tab.current,
          parent: document.querySelector("[data-page-back]")?.getAttribute("href") ?? null,
        });
        if (step === "background") void toBackground();
        else if (step === "history") void navigate(-1);
        // In place of this page: Back from there must not come here again.
        else void navigate(step.to, { replace: true });
      }),
    [navigate],
  );
}
