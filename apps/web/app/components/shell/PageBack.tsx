import type { ComponentProps } from "react";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BackLink, HIT_AREA } from "~/components/ui";
import { TAB_TAP } from "~/lib/app-shell/groupSections";
import { BarTitle } from "./BarTitle";

/** From here up the link is in the page (Tailwind's `sm`); the header's section links need the room. */
const WIDE = "(min-width: 40rem)";
const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isWide = () => window.matchMedia(WIDE).matches;
const wideOnServer = () => true;

/** The header's place for it (`FrameHeader`). */
const findSlot = () =>
  typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-back-slot]");

/**
 * In the header: the group name's size, a 44px target, and it gives way when the bar is tight. Beside the
 * page's name (`BarTitle`) it is its arrow alone, still named by its label.
 */
const IN_BAR = `${HIT_AREA} min-w-0 shrink pr-2 text-base group-has-[[data-bar-title]]/lead:min-w-11 group-has-[[data-bar-title]]/lead:justify-start group-has-[[data-bar-title]]/lead:[&>span]:sr-only`;

/**
 * An /app page's way back ("← Contacts"), in place of the kit's `BackLink`
 * (same props): below `sm` it is in the header, where it stays as the page
 * scrolls; from `sm`, or with no header, above the heading where the page puts
 * it. Always one link, and `className` is for the one in the page only. The
 * page owns the address, the label and the press handler, wherever it shows.
 * A tab's page it leads to is as one its tab opened: the phone's Back leaves
 * the app there, not to the page just left (`TAB_TAP`).
 * In the header it brings the page's name with it, once scrolled (`BarTitle`).
 */
export function PageBack({ className, ...link }: ComponentProps<typeof BackLink>) {
  const wide = useSyncExternalStore(subscribeWide, isWide, wideOnServer);
  const [slot, setSlot] = useState(findSlot);
  // On a first load the header comes in the same commit as the page: found here, before the first paint.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the header's element, there only once committed
  useLayoutEffect(() => setSlot(findSlot()), []);
  if (wide || !slot) return <BackLink state={TAB_TAP} {...link} className={className} data-page-back="" />;
  return (
    <>
      {createPortal(<BackLink state={TAB_TAP} {...link} className={IN_BAR} data-page-back="" />, slot)}
      <BarTitle />
    </>
  );
}
