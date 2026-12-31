import type { Unlisten } from "./platform";

import { useEffect, useRef } from "react";
import { isNativeApp } from "./platform";

// The phone's own marks over the page (the clock, the battery, the bottom bar) are light where what is drawn
// behind them is dark, and dark where it is light: never by the phone's setting, which a chosen theme can differ
// from. Nothing on the web, whose bundle drops the plugin.

const DARK = "(prefers-color-scheme: dark)";

/** What is under the clock: dark in either theme, or the neutral fill, dark on the light page and light on the dark. */
type Ground = "dark" | "neutral";
/** What stands over the page now, the last on top: each until it is let go. */
const over: { ground: Ground }[] = [];

const pageIsDark = () => {
  const { theme } = document.documentElement.dataset;
  return theme ? theme === "dark" : window.matchMedia(DARK).matches;
};
const isDark = () => {
  const ground = over.at(-1)?.ground;
  return ground === "dark" || pageIsDark() !== (ground === "neutral");
};

function setMarks() {
  if (import.meta.env.BUILD_TARGET !== "native" || !isNativeApp()) return;
  import("@capacitor/core")
    .then(({ SystemBars, SystemBarsStyle }) =>
      // Capacitor names the background: `Dark` is light marks.
      SystemBars.setStyle({
        style: isDark() ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }),
    )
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

/** In what fills the screen under the clock in place of the page (a photo, the camera): the marks are its own while it stands. */
export function MarksOver({ ground }: { ground: Ground }) {
  const own = useRef<{ ground: Ground }>({ ground });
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
    own.current.ground = ground;
    setMarks();
  }, [ground]);
  return null;
}
