import type { FormEvent } from "react";

import { useCallback } from "react";
import { useSubmit } from "react-router";
import { useOnce } from "./useOnce";

/**
 * One press, one request (B-1): an onSubmit for every account form. It
 * submits through the router itself and drops any further submit until that
 * one has finished. The buttons' `disabled` only lands on the next render,
 * which two quick taps can beat.
 */
export function useSubmitOnce() {
  const submit = useSubmit();
  const once = useOnce();
  return useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      void once(() => submit(submitter instanceof HTMLButtonElement ? submitter : form, { method: "post" }));
    },
    [once, submit],
  );
}
