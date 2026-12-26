import type { AppOffer } from "./storeLinks";

import { useSyncExternalStore } from "react";
import { hasCoarsePointer } from "../assistant/canDictate";
import { onDemo } from "../marketing/noindex";
import { APPLE_APP_ID, appOffer, storeFor } from "./storeLinks";

// What this device is offered of the app in the stores, right now. None in the
// app itself, and none on the demo, where a visitor's copy is temporary.

let appleId = APPLE_APP_ID;
let offer: AppOffer | null | undefined;

/** The offer on this device (the same object each time, so a component can read it live). */
export function currentAppOffer(): AppOffer | null {
  if (offer === undefined)
    offer =
      import.meta.env.BUILD_TARGET === "native" || onDemo()
        ? null
        : appOffer(storeFor(navigator, hasCoarsePointer()), appleId);
  return offer;
}

const never = () => () => {};

/** `currentAppOffer()` for a component; null on the server and before hydration. */
export const useAppOffer = (): AppOffer | null => useSyncExternalStore(never, currentAppOffer, () => null);

/** Tests and pictures only: the App Store id to offer (a made-up one), and the device asked afresh. */
export function resetAppOffer(id: string | null = APPLE_APP_ID): void {
  appleId = id;
  offer = undefined;
}
