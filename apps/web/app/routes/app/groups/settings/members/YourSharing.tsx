import type { ContactValues } from "@caretook/data/schema";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";

import { members } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { Chevron, Collapse } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { memberShare, parseSharedFields, sharedSummary } from "~/lib/profiles/memberContact";
import { SharingForm } from "./SharingForm";
import { visibleSharedFields } from "@caretook/data/domain";

/** Your own card's "What this group sees": closed, what you share; open, the form. */
export function YourSharing({
  member,
  contact,
  recipientName,
}: {
  member: MemberDetailRow;
  contact: ContactValues;
  recipientName: string;
}) {
  const t = useText(members);
  const words = useWords();
  const [open, setOpen] = useState(false);
  const formId = useId();
  return (
    <div className="mt-2 pl-12">
      <button
        type="button"
        className="link link-hover flex items-center gap-1 text-sm font-medium"
        aria-expanded={open}
        aria-controls={formId}
        data-sharing-toggle=""
        onClick={() => setOpen(!open)}
      >
        <Chevron open={open} />
        {t("sharing.legend")}
      </button>
      {!open && (
        <p data-sharing-summary="" className="text-muted text-sm">
          {sharedSummary(visibleSharedFields(memberShare(member)), words)}
        </p>
      )}
      <Collapse open={open} id={formId} className="-ml-12">
        <SharingForm
          userId={member.user_id}
          contact={contact}
          sharedFields={parseSharedFields(member.shared_fields)}
          relationship={member.relationship}
          recipientName={recipientName}
        />
      </Collapse>
    </div>
  );
}
