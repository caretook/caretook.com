import type { DeletionTerms } from "./accountActions";

import { useState } from "react";
import { CheckField, Notice } from "~/components/ui";
import { accountDeletionTerms, DELETE_COPY, DELETE_RECORDS_LABEL, isAccountEmail } from "./accountActions";
import { HelpAction } from "./HelpAction";
import { RecordsToDelete } from "./RecordsToDelete";

/**
 * Delete account: a confirm that says what goes and what stays, with a box for
 * the records they added (ticked, it shows what each group would lose), a reason and the account's email typed. A shared
 * group's last owner is refused there, with the groups.
 */
export function DeleteAccountAction({ userId, email }: { userId: string; email: string }) {
  const [records, setRecords] = useState(false);
  return (
    <HelpAction
      intent="delete"
      copy={DELETE_COPY}
      variant="dangerQuiet"
      values={{ records: String(records) }}
      typed={{
        label: `Type ${email} to confirm`,
        matches: (text) => isAccountEmail(text, email),
        inputMode: "email",
        name: "confirmEmail",
      }}
      onOpen={() => setRecords(false)}
    >
      <div className="mb-3 space-y-3">
        <CheckField
          label={DELETE_RECORDS_LABEL}
          help="Only when the person asked for it. Their records belong to the group."
          checked={records}
          onChange={(e) => setRecords(e.target.checked)}
        />
        <DeletionTermsList terms={accountDeletionTerms(records)} />
        {records && <RecordsToDelete userId={userId} withAccount />}
      </div>
    </HelpAction>
  );
}

/** What a deletion takes and leaves, and what else to know first. */
export function DeletionTermsList({ terms: { goes, stays, notes } }: { terms: DeletionTerms }) {
  return (
    <div className="space-y-3 text-sm" data-deletion-terms="">
      <div data-goes="">
        <p className="font-medium">What goes</p>
        <Lines lines={goes} />
      </div>
      <div data-stays="">
        <p className="font-medium">What stays</p>
        <Lines lines={stays} />
      </div>
      {notes.length > 0 && (
        <Notice tone="warning" data-notes="">
          <span className="font-medium">Before you delete</span>
          <Lines lines={notes} />
        </Notice>
      )}
    </div>
  );
}

function Lines({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="list-disc ps-5">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
