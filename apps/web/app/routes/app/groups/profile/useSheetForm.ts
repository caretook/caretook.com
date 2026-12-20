import type { ActionResult } from "~/lib/core/api";

import { useEffect, useRef } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

/**
 * A profile sheet's form: its fetcher, the last save's answer, and each
 * field's error. A save calls `onDone`; a refusal puts focus on the first
 * field it's about. `submit` posts something else than the fields (a
 * Remove), as the user the sheet was shown to.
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
  const { userId } = useLoaderData<{ userId: string }>();
  const submit = (fields: Record<string, string>) =>
    void fetcher.submit({ ...fields, [FOR_USER_FIELD]: userId }, { method: "post" });
  return { Form: fetcher.Form, submit, busy, result, formRef, error };
}
