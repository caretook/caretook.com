import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import {
  scheduleOfferSnapshot,
  subscribeScheduleOffer,
  takeScheduleOffer,
} from "~/lib/medications/scheduleOffer";

/**
 * Takes the offer of the medications just added from a check once this page
 * shows one (of `ids`, by `ready`: no sheet of the page's own is over it),
 * and brings the first of their rows, which `onTaken` opens the strips in,
 * into view: new rows stand where the list's order puts them, often off a
 * phone's screen.
 */
export function useScheduleOffer(
  groupId: string,
  ids: readonly string[],
  onTaken: (medicationIds: readonly string[]) => void,
  ready = true,
) {
  const offer = useSyncExternalStore(subscribeScheduleOffer, scheduleOfferSnapshot, scheduleOfferSnapshot);
  const shown = !!offer && ready && offer.medicationIds.some((id) => ids.includes(id));
  const toShow = useRef<readonly string[] | null>(null);
  const take = useEffectEvent(() => {
    const taken = takeScheduleOffer(groupId, ids);
    if (!taken) return;
    toShow.current = taken;
    onTaken(taken);
  });
  useEffect(() => {
    if (shown) take();
  }, [shown, offer]);
  // After each render, until the one with their strips.
  useEffect(() => {
    const taken = toShow.current;
    if (!taken) return;
    const first = [...document.querySelectorAll<HTMLElement>("[data-schedule-strip]")].find((strip) =>
      taken.includes(strip.dataset.scheduleStrip ?? ""),
    );
    if (!first) return;
    toShow.current = null;
    first.scrollIntoView({ block: "center" });
  });
}
