import type { ComponentProps } from "react";

import { lazy, Suspense, useCallback, useState } from "react";
import { Message } from "~/components/ui";

// The sheet and its search load only when it opens.
const PeopleSheet = lazy(() => import("./PeopleSheet").then((m) => ({ default: m.PeopleSheet })));

export type EntryPeopleProps = Pick<
  ComponentProps<typeof PeopleSheet>,
  "entry" | "pending" | "ensureStored" | "needs"
>;

/**
 * The People sheet of a note or event (writers only), where providers,
 * caretakers and roles are added and taken off: `open` is the page's ⋯ menu's
 * Add people. `element` is the sheet while it's open, and an Undo refused once
 * it has closed, said above the page's sections until it opens again.
 */
export function usePeopleSheet(props: EntryPeopleProps) {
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
      {isOpen && (
        <Suspense fallback={null}>
          <PeopleSheet {...props} isOpen onClose={close} onUndoRefused={setRefused} />
        </Suspense>
      )}
    </>
  );
  return { open, element };
}
