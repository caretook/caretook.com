import type { ActionResult } from "~/lib/core/api";

import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

/**
 * A profile sheet's form: its fetcher, the last save's answer, and each
 * field's error. A save calls `onDone`; a refusal puts focus on the first
 * field it's about.
 */
export function useSheetForm<Field extends string>(onDone: () => void) {
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!result) return;
    if (result.ok) onDone();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result, onDone]);
  const error = (field: Field) =>
    result && !result.ok ? result.issues.find((issue) => issue.path === field)?.message : undefined;
  return { Form: fetcher.Form, busy, result, formRef, error };
}
