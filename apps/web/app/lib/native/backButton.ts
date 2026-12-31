import type { Unlisten } from "./platform";

import { useEffect } from "react";
import { useNavigate } from "react-router";
import { closeTopLayer } from "~/components/ui";
import { GROUP_SECTIONS } from "../app-shell/groupSections";
import { HOME } from "../core/urls";
import { nativePlatform } from "./platform";

// Android's Back, its button and its edge swipe alike. The App plugin takes the press whether or not
// anyone listens, so what it does is all here: close the top layer, else leave the page.

/** Pages Back leaves the app from: the groups list, sign-in and each section's own page. */
export function isTopPage(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/" || path === HOME || path === "/sign-in") return true;
  const group = /^\/app\/groups\/([^/]+)/.exec(path)?.[1];
  return !!group && GROUP_SECTIONS.some((section) => section.path(decodeURIComponent(group)) === path);
}

/** Where a press with no layer open goes: out of the app, a step back, or to the page this one belongs to. */
export type BackStep = "background" | "history" | { to: string };

/**
 * `index` is this page's place in the app's own history (0: the first). A page a link or a
 * notification opened has nothing behind it, so it goes to its own Back link's page (`parent`).
 */
export function backStep({
  pathname,
  index,
  parent,
}: {
  pathname: string;
  index: number;
  parent: string | null;
}): BackStep {
  if (isTopPage(pathname)) return "background";
  if (index > 0) return "history";
  if (parent) return { to: parent };
  return pathname.startsWith(`${HOME}/`) ? { to: HOME } : "background";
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

export function useBackButton() {
  const navigate = useNavigate();
  useEffect(
    () =>
      onBack(() => {
        if (closeMentions() || closeTopLayer()) return;
        const step = backStep({
          pathname: window.location.pathname,
          index: (window.history.state as { idx?: number } | null)?.idx ?? 0,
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
