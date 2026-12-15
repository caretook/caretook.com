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

/**
 * The page of an account that's gone (admins only): when it was deleted, and
 * Delete their records, with a reason and the word DELETE typed (no address is
 * left to type). It can be run again.
 */
export function DeletedAccount({ userId, deletedAt }: { userId: string; deletedAt: string }) {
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
      >
        <div className="mb-3">
          <DeletionTermsList terms={DELETE_RECORDS_TERMS} />
        </div>
      </HelpAction>
    </AdminCard>
  );
}
