import type { ContactHere } from "~/lib/providers/scannedContacts";
import type { ListedContacts } from "./ContactsReview";

import { scan } from "@caretook/data/i18n";
import { useState } from "react";
import { useScanDoor } from "~/components/quick-entry/useScanDoor";
import { ScanScreen } from "~/components/scan";
import { useText } from "~/lib/i18n/useText";
import { contactReader } from "~/lib/providers/contactReader";
import { scanFrom } from "~/lib/scan/scanFound";
import { ContactsReview, listedContacts } from "./ContactsReview";

/**
 * The scan of a page of contacts (a care team page, a staff list, a discharge sheet, a card), for Add contact.
 * One contact or many, they are checked row by row here, saved together, and then `onScanned`. A page is read
 * from a photo or a file, so there is no moving camera. With more than one page scanned ("Done, scan another")
 * they wait in Jot, which opens over the form (`useScanDoor`). Loaded only when it opens.
 */
export default function ContactScan({
  providers,
  onScanned,
  onCancel,
}: {
  /** The group's contacts: a row of the same name is here already, and a place of the same name is reused. */
  providers: readonly ContactHere[];
  onScanned: (count: number) => void;
  onCancel: () => void;
}) {
  const said = useText(scan);
  const [listed, setListed] = useState<ListedContacts | null>(null);
  const door = useScanDoor<"contacts">({
    onOne: (found) => {
      const first = found.readings[0];
      if (first?.rows !== "many") return onCancel();
      setListed(listedContacts(first.found, scanFrom(found, first)));
    },
    onMany: onCancel,
    onCancel,
  });

  if (door.away) return null;
  if (!listed)
    return (
      <ScanScreen
        readers={[contactReader]}
        words={{
          title: said("contact.title"),
          sheet: said("contact.sheet"),
          how: said("contact.how"),
          nothing: said("contact.nothing"),
        }}
        another={door.another}
        onDone={door.done}
        onCancel={onCancel}
      />
    );

  return <ContactsReview listed={listed} providers={providers} onSaved={onScanned} onCancel={onCancel} />;
}
