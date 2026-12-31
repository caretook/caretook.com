import { useSyncExternalStore } from "react";
import { hasCoarsePointer, isPhoneOrTablet, type TouchNav } from "../core/touchDevice";

export { hasCoarsePointer };

/** The parts of `navigator` the rule reads. */
export type DictationNav = TouchNav;

/** Whether the keyboard has a microphone worth pointing at: a phone's or a tablet's has. */
export const canDictate = isPhoneOrTablet;

const never = () => () => {};

/** `canDictate(navigator)` for a component: false on the server and before hydration. */
export function useCanDictate(): boolean {
  return useSyncExternalStore(
    never,
    () => canDictate(navigator),
    () => false,
  );
}
