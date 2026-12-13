import type { FormEvent } from "react";

import { useEffect, useRef } from "react";

/**
 * One press, one save: refuses a save while another is out. `state` and
 * `data` are the fetcher's, or a page's `useNavigation().state` and
 * `useActionData()`; an answer, refused or not, frees it.
 * - `submitOnce(check?)`: a form's `onSubmit`. `check` is the form's own look
 *   before saving; a submit it stops (`preventDefault`) isn't out.
 * - `saveOnce(save)`: runs `save`, a plain `fetcher.submit`, which must submit.
 */
export function useSaveOnce(state: "idle" | "loading" | "submitting", data: unknown) {
  // A ref, not `busy`: that lands on a later render, which a double click beats.
  const saving = useRef(false);
  useEffect(() => {
    if (state === "idle") saving.current = false;
  }, [state, data]);
  return {
    submitOnce: (check?: (event: FormEvent<HTMLFormElement>) => void) => {
      return (event: FormEvent<HTMLFormElement>) => {
        if (saving.current) return event.preventDefault();
        check?.(event);
        saving.current = !event.defaultPrevented;
      };
    },
    saveOnce: (save: () => void) => {
      if (saving.current) return;
      saving.current = true;
      save();
    },
  };
}
