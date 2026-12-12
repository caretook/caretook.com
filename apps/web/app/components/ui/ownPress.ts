import type { KeyboardEvent, MouseEvent } from "react";

/**
 * A button's press of its own: the rest of a double click (a click's `detail` counts its presses)
 * or of a held Enter, begun on another control and landing on this one as it moves under the
 * pointer or takes focus, does nothing, as nobody has read it. A single click or Enter still acts.
 */
export const ownPress = (act: () => void) => ({
  onClick: (event: MouseEvent) => {
    if (event.detail < 2) act();
  },
  onKeyDown: (event: KeyboardEvent) => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  },
});
