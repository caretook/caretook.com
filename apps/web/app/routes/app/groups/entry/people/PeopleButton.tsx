import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { lazy, Suspense, useCallback, useState } from "react";
import { Button, Message } from "~/components/ui";

// The sheet and its search load only when it opens.
const PeopleSheet = lazy(() => import("./PeopleSheet").then((m) => ({ default: m.PeopleSheet })));

export type PeopleButtonProps = Pick<
  ComponentProps<typeof PeopleSheet>,
  "entry" | "pending" | "ensureStored" | "needs"
>;

/**
 * An entry page section's button (writers only): an icon alone, named for
 * what it does there (`label`: "Link a provider", "Add a caretaker", "Edit
 * roles"), that opens the one People sheet, on its `tab` when it has tabs.
 * An Undo refused once the sheet has closed is said beside it, until the sheet
 * opens again.
 */
export function PeopleButton({
  label,
  icon,
  tab,
  data,
  ...props
}: PeopleButtonProps & {
  label: string;
  icon: LucideIcon;
  tab?: "people" | "needs";
  /** Its data hook. */
  data: Record<`data-${string}`, string>;
}) {
  const [isOpen, setOpen] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        shape="round"
        icon={icon}
        label={label}
        onClick={() => {
          setRefused(null);
          setOpen(true);
        }}
        {...data}
      />
      {refused && (
        <Message tone="error" className="w-full">
          {refused}
        </Message>
      )}
      {isOpen && (
        <Suspense fallback={null}>
          <PeopleSheet {...props} tab={tab} isOpen onClose={close} onUndoRefused={setRefused} />
        </Suspense>
      )}
    </>
  );
}
