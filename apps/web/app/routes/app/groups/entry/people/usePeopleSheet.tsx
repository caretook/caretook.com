import type { ComponentProps, ReactNode } from "react";

import { lazy, Suspense, useCallback, useState } from "react";
import { Message } from "~/components/ui";

// Each sheet and its search load only when it opens.
const PeopleSheet = lazy(() => import("./PeopleSheet").then((m) => ({ default: m.PeopleSheet })));
const ProvidersSheet = lazy(() => import("./ProvidersSheet").then((m) => ({ default: m.ProvidersSheet })));

export type EntryPeopleProps = Pick<
  ComponentProps<typeof PeopleSheet>,
  "entry" | "pending" | "ensureStored" | "needs"
>;

export type EntryProvidersProps = Pick<
  ComponentProps<typeof ProvidersSheet>,
  "entry" | "pending" | "ensureStored"
>;

type SheetCallbacks = { onClose: () => void; onUndoRefused: (error: string) => void };

/**
 * A sheet of the entry page, opened from its ⋯ menu. `element` is the sheet
 * while it's open, and an Undo refused once it has closed, said above the
 * page's sections until it opens again.
 */
function useEntrySheet(sheet: (callbacks: SheetCallbacks) => ReactNode) {
  const [isOpen, setOpen] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const close = useCallback(() => setOpen(false), []);
  const open = useCallback(() => {
    setRefused(null);
    setOpen(true);
  }, []);
  const element = (
    <>
      {refused && (
        <Message tone="error" className="w-full" data-people-refused="">
          {refused}
        </Message>
      )}
      {isOpen && <Suspense fallback={null}>{sheet({ onClose: close, onUndoRefused: setRefused })}</Suspense>}
    </>
  );
  return { open, element };
}

/**
 * The People sheet of a note or event (writers only), where caretakers and
 * roles are added and taken off: the ⋯ menu's Manage caretakers.
 */
export function usePeopleSheet(props: EntryPeopleProps) {
  return useEntrySheet((callbacks) => <PeopleSheet {...props} {...callbacks} isOpen />);
}

/** The providers sheet of a note or event (writers only): the ⋯ menu's Manage providers. */
export function useProvidersSheet(props: EntryProvidersProps) {
  return useEntrySheet((callbacks) => <ProvidersSheet {...props} {...callbacks} isOpen />);
}
