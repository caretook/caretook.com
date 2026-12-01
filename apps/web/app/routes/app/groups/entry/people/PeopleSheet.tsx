import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { PendingProviders } from "./useSheetRemovals";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect, useState } from "react";
import { Sheet } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { PeopleTab } from "./PeopleTab";

type PeopleSheetProps = {
  entry: EntryOfPeople;
  /** A draft's providers, listed as linked until it's saved (then they are). */
  pending: PendingProviders;
  onClose: () => void;
};

/** What the sheet shows, each under its own title. */
type Step = "list";

/**
 * Everyone on a note or event, providers and people, in one sheet. Writers
 * only: it closes when the role that lets one write is lost, and the role back
 * doesn't open it again. Each change saves as it's made, and opening it on a
 * draft stores nothing.
 */
export function PeopleSheet({ isOpen, ...props }: PeopleSheetProps & { isOpen: boolean }) {
  const { canWrite } = useGroup();
  const { onClose } = props;
  const lost = isOpen && !canWrite;
  useEffect(() => {
    if (lost) onClose();
  }, [lost, onClose]);
  // Unmounted when closed, so it opens on the list again, with nothing asked.
  return isOpen && canWrite ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ entry, pending, onClose }: PeopleSheetProps) {
  const t = useText(entryMembersText);
  const [step] = useState<Step>("list");
  return (
    <Sheet isOpen onOpenChange={(open) => !open && onClose()} title={t(`sheet.${step}.title`)}>
      <PeopleTab entry={entry} pending={pending} />
    </Sheet>
  );
}
