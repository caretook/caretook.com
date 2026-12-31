import type { FormEvent } from "react";

import { useEffect, useRef } from "react";
import { feltSave } from "./savedTap";

/**
 * How long after its save goes through a form refuses another: the rest of a
 * double press. Not `useHold`'s `HOLD_MS`, how long a pressed row keeps its
 * place: importing that would put `useHold` in the root bundle, and the two may differ.
 */
export const SAVED_HOLD_MS = 500;

/**
 * One press, one save: refuses a save while another is out. `state` and
 * `data` are the fetcher's, or a page's `useNavigation().state` and
 * `useActionData()`; an answer, refused or not, frees it.
 * - `submitOnce(check?)`: a form's `onSubmit`. `check` is the form's own look
 *   before saving; a submit it stops (`preventDefault`) isn't out. After a
 *   save that went through (`data.ok`) it refuses for `SAVED_HOLD_MS` more: the rest
 *   of a double press can land after a quick local write's answer, while the
 *   sheet is still closing.
 * - `saveOnce(save)`: runs `save`, a plain `fetcher.submit`, which must submit.
 *   Not held after its answer: the next press may be another action.
 *
 * In the phone apps a form's save that went through is felt (`feltSave`); a
 * button's only with `felt`, as it may be no save (a link made, an invite cancelled).
 */
export function useSaveOnce(state: "idle" | "loading" | "submitting", data: unknown) {
  // A ref, not `busy`: that lands on a later render, which a double click beats.
  const saving = useRef(false);
  const felt = useRef(false);
  const began = useRef(0);
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (state !== "idle" || !saving.current) return;
    saving.current = false;
    if (!wentThrough(data)) return;
    if (felt.current) feltSave("guard", began.current);
    held.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => (held.current = false), SAVED_HOLD_MS);
  }, [state, data]);
  return {
    submitOnce: (check?: (event: FormEvent<HTMLFormElement>) => void) => {
      return (event: FormEvent<HTMLFormElement>) => {
        if (saving.current || held.current) return event.preventDefault();
        check?.(event);
        saving.current = !event.defaultPrevented;
        felt.current = true;
        began.current = Date.now();
      };
    },
    saveOnce: (save: () => void, options?: { felt?: boolean }) => {
      if (saving.current) return;
      saving.current = true;
      felt.current = options?.felt ?? false;
      began.current = Date.now();
      save();
    },
  };
}

const wentThrough = (data: unknown) =>
  typeof data === "object" && data !== null && "ok" in data && data.ok === true;
