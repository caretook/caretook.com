import type { AppOffer, Listed } from "./storeLinks";

import { useSyncExternalStore } from "react";
import { hasCoarsePointer } from "../assistant/canDictate";
import { onDemo } from "../marketing/noindex";
import { appOffer, LISTED, storeFor } from "./storeLinks";

// What this device is offered of the app in the stores, right now. None in the
// app itself, none on the demo, where a visitor's copy is temporary, and none
// where no store the device could use has the app.

let listed = LISTED;
let offer: AppOffer | null | undefined;

/** The offer on this device (the same object each time, so a component can read it live). */
export function currentAppOffer(): AppOffer | null {
  if (offer === undefined)
    offer =
      import.meta.env.BUILD_TARGET === "native" || onDemo()
        ? null
        : appOffer(storeFor(navigator, hasCoarsePointer()), listed);
  return offer;
}

/** Whether any store lists the app: what a page can know before it knows the device. */
export const anyStoreLists = (): boolean => listed.appleId !== null || listed.play;

const never = () => () => {};

/** `currentAppOffer()` for a component; null on the server and before hydration. */
export const useAppOffer = (): AppOffer | null => useSyncExternalStore(never, currentAppOffer, () => null);

/** False on the server and before hydration, while `useAppOffer` can't answer yet. */
export const useOfferKnown = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/** Tests and pictures only: what the stores have (a made-up App Store id), and the device asked afresh. */
export function resetAppOffer(has: Listed = LISTED): void {
  listed = has;
  offer = undefined;
}
