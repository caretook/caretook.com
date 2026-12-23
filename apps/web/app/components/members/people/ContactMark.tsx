import type { EntryContact } from "@caretook/data/domain";

import { ProviderTypeIcon } from "~/components/providers/ProviderTypeIcon";
import { firstNameOf } from "~/lib/care-groups/personName";
import { isProviderType } from "~/lib/providers/providers.sync";

/** A saved person's kind as its icon; plain for a kind this build doesn't know, faded once they're deleted. */
export function ContactIcon({ contact, className }: { contact: { type: string } | null; className: string }) {
  const kind = contact?.type;
  return (
    <ProviderTypeIcon
      type={kind && isProviderType(kind) ? kind : "person"}
      removed={!contact}
      className={className}
    />
  );
}

/**
 * A saved person without an account, on a row: their kind's icon and first
 * name, so they never read as a member. `label`, their full name ("Removed
 * provider" once deleted, shown whole), is the accessible name and title.
 */
export function ContactMark({
  contact,
  label,
  ...data
}: {
  contact: Pick<EntryContact, "type"> | null;
  label: string;
  [attribute: `data-${string}`]: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="text-muted pointer-events-auto flex max-w-40 min-w-0 items-center gap-1.5 text-sm"
      {...data}
    >
      <ContactIcon contact={contact} className="size-6" />
      <span className="truncate">{contact ? firstNameOf(label) : label}</span>
    </span>
  );
}
