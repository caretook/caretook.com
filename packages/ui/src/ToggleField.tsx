import type { CheckFieldProps } from "./CheckField";

import { CheckRow } from "./CheckField";

/**
 * A switch: a native checkbox with the `switch` role (an on/off setting saved
 * as it changes), laid out as `CheckField` is: the label beside it (tapping
 * it toggles), its help and error under it, describing it. While its change
 * is being saved it is `busy` (with `checked`): it keeps its look and the
 * focus, and a tap does nothing. `disabled` is for one that can't be used.
 */
export function ToggleField({ busy = false, onChange, ...props }: CheckFieldProps & { busy?: boolean }) {
  return (
    <CheckRow
      {...props}
      look="toggle"
      aria-disabled={busy || undefined}
      onChange={busy ? () => undefined : onChange}
    />
  );
}
