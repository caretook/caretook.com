import type { Unlisten } from "./platform";

import { useEffect, useRef } from "react";
import { nativePlatform } from "./platform";

// The phone's own marks over the page (the clock, the battery, the bottom bar) are light where what is drawn
// behind them is dark, and dark where it is light: never by the phone's setting, which a chosen theme can differ
// from. Nothing on the web, whose bundle drops the plugin.

const DARK = "(prefers-color-scheme: dark)";

/** Dark in either theme, or the neutral fill, dark on the light page and light on the dark. */
type Ground = "dark" | "neutral";
type Over = { ground: Ground; atFoot: boolean };
/** What stands over the page now, the last on top: each until it is let go. */
const over: Over[] = [];

const pageIsDark = () => {
  const { theme } = document.documentElement.dataset;
  return theme ? theme === "dark" : window.matchMedia(DARK).matches;
};
const isDark = (on: Over | undefined) => on?.ground === "dark" || pageIsDark() !== (on?.ground === "neutral");

/**
 * Whether the page itself is under the marks. In an Android web view before 140 it isn't: Capacitor keeps the page
 * between them (`SystemBars.java`), on strips of the phone's own light or dark, where its own marks are right.
 */
function pageIsUnder() {
  const platform = nativePlatform();
  if (platform !== "android") return platform === "ios";
  return Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1]) >= 140;
}

function setMarks() {
  if (import.meta.env.BUILD_TARGET !== "native" || !pageIsUnder()) return;
  import("@capacitor/core")
    .then(async ({ SystemBars, SystemBarsStyle, SystemBarType }) => {
      // Capacitor names the background: `Dark` is light marks.
      const style = (on: Over | undefined) => (isDark(on) ? SystemBarsStyle.Dark : SystemBarsStyle.Light);
      const foot = over.filter(({ atFoot }) => atFoot).at(-1);
      // The clock last: an iPhone has only its marks, and sets them whichever bar is named.
      await SystemBars.setStyle({ bar: SystemBarType.NavigationBar, style: style(foot) });
      await SystemBars.setStyle({ bar: SystemBarType.StatusBar, style: style(over.at(-1)) });
    })
    .catch((error: unknown) => console.error("System bars: couldn't set their marks", error));
}

/** The marks follow the page's theme, chosen here or the phone's, as it changes. */
export function followPageTheme(): Unlisten {
  setMarks();
  const phone = window.matchMedia(DARK);
  phone.addEventListener("change", setMarks);
  const chosen = new MutationObserver(setMarks);
  chosen.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    phone.removeEventListener("change", setMarks);
    chosen.disconnect();
  };
}

/**
 * In what stands under the clock in place of the page (a photo, the camera): the marks are its own while it does.
 * `atFoot`: it fills the screen, so it is under the bottom bar too.
 */
export function MarksOver({ ground, atFoot = false }: { ground: Ground; atFoot?: boolean }) {
  const own = useRef<Over>({ ground, atFoot });
  useEffect(() => {
    const one = own.current;
    over.push(one);
    return () => {
      over.splice(over.indexOf(one), 1);
      setMarks();
    };
  }, []);
  // Another ground keeps its place: what opened over it stays on top.
  useEffect(() => {
    Object.assign(own.current, { ground, atFoot });
    setMarks();
  }, [ground, atFoot]);
  return null;
}
