import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import {
  scheduleOfferSnapshot,
  subscribeScheduleOffer,
  takeScheduleOffer,
} from "~/lib/medications/scheduleOffer";

/**
 * Takes the offer of a medication just added from a check once this page
 * shows it (one of `ids`, by `ready`: no sheet of the page's own is over it),
 * and brings its row, which `onTaken` opens the strip in, into view: the new
 * row stands where the list's order puts it, often off a phone's screen.
 */
export function useScheduleOffer(
  groupId: string,
  ids: readonly string[],
  onTaken: (medicationId: string) => void,
  ready = true,
) {
  const offer = useSyncExternalStore(subscribeScheduleOffer, scheduleOfferSnapshot, scheduleOfferSnapshot);
  const shown = !!offer && ready && ids.includes(offer.medicationId);
  const toShow = useRef<string | null>(null);
  const take = useEffectEvent(() => {
    const id = takeScheduleOffer(groupId, ids);
    if (!id) return;
    toShow.current = id;
    onTaken(id);
  });
  useEffect(() => {
    if (shown) take();
  }, [shown, offer]);
  // After each render, until the one with its strip.
  useEffect(() => {
    if (!toShow.current) return;
    const strip = document.querySelector(`[data-schedule-strip="${toShow.current}"]`);
    if (!strip) return;
    toShow.current = null;
    strip.scrollIntoView({ block: "center" });
  });
}
