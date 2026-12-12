import type { ActionResult } from "~/lib/core/api";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useFetcher } from "react-router";

/**
 * An EntryForm's save: the fetcher it posts through, the result to show, and
 * what happens after a successful save. Adding clears the form for the next
 * entry (`resetKey` changes, so per-reading state such as warnings starts
 * over); both then call `onDone`. Each result counts once.
 *
 * `afterSave` is work that goes with a successful save (storing the picked
 * files): awaited once, before the reset and `onDone`, the form `busy`
 * meanwhile. If it throws, that is logged and the form still finishes. It runs
 * on when the form goes first, which then neither resets nor calls `onDone`.
 */
export function useEntryFormSave({
  adding,
  onDone,
  afterSave,
}: {
  adding: boolean;
  onDone?: () => void;
  afterSave?: () => Promise<void>;
}) {
  const fetcher = useFetcher<ActionResult>();
  const formRef = useRef<HTMLFormElement>(null);
  const [resetKey, setResetKey] = useState(0);
  const [savedResult, setSavedResult] = useState<ActionResult | undefined>(undefined);

  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  // The saved result whose `afterSave` has settled.
  const [settled, setSettled] = useState<ActionResult | undefined>(undefined);
  const finishing = !!afterSave && !!result?.ok && result !== settled;
  // Adjusted during render, not in an effect.
  if (adding && result?.ok && !finishing && result !== savedResult) {
    setSavedResult(result);
    setResetKey((k) => k + 1);
  }

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const finish = useEffectEvent(() => {
    if (adding) formRef.current?.reset();
    onDone?.();
  });
  const startAfterSave = useEffectEvent(() => afterSave?.());
  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data?.ok || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    const saved = fetcher.data;
    const after = startAfterSave();
    if (!after) {
      finish();
      return;
    }
    void after
      .catch((error: unknown) => console.error("Couldn't finish what goes with a saved entry", error))
      .then(() => {
        if (!mounted.current) return;
        setSettled(saved);
        finish();
      });
  }, [fetcher.state, fetcher.data]);

  return {
    Form: fetcher.Form,
    formRef,
    resetKey,
    busy: fetcher.state !== "idle" || finishing,
    /** The last save's outcome, once it's finished. */
    result,
    issues: result && !result.ok ? result.issues : [],
  };
}
