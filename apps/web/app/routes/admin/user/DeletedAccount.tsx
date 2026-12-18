import { useState } from "react";
import { AdminCard } from "../AdminCard";
import { adminTime } from "../accountDisplay";
import {
  DELETE_RECORDS_COPY,
  DELETE_RECORDS_TERMS,
  DELETE_RECORDS_WORD,
  isDeleteWord,
} from "./accountActions";
import { DeletionTermsList } from "./DeleteAccountAction";
import { HelpAction } from "./HelpAction";
import { RecordsToDelete } from "./RecordsToDelete";

/**
 * The page of an account that's gone (admins only): when it was deleted, and
 * Delete their records, with what each group would lose, a reason and the word DELETE typed (no address is
 * left to type). It can be run again.
 */
export function DeletedAccount({ userId, deletedAt }: { userId: string; deletedAt: string }) {
  // Counted again on each opening: a run may have changed them.
  const [openings, setOpenings] = useState(0);
  return (
    <AdminCard id="deleted-account" level={1} title="Deleted account" data-user-section="deleted">
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="text-muted">Deleted</dt>
        <dd data-deleted-at="">
          <time dateTime={deletedAt}>{adminTime(deletedAt)}</time>
        </dd>
        <dt className="text-muted">Account id</dt>
        <dd className="break-all">{userId}</dd>
      </dl>
      <HelpAction
        intent="deleteRecords"
        copy={DELETE_RECORDS_COPY}
        variant="dangerQuiet"
        typed={{
          label: `Type ${DELETE_RECORDS_WORD} to confirm`,
          matches: isDeleteWord,
          name: "confirmWord",
        }}
        onOpen={() => setOpenings((n) => n + 1)}
      >
        <div className="mb-3 space-y-3">
          <DeletionTermsList terms={DELETE_RECORDS_TERMS} />
          {openings > 0 && <RecordsToDelete key={openings} userId={userId} />}
        </div>
      </HelpAction>
    </AdminCard>
  );
}
