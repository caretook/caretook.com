import type { ProfileSheet } from "~/lib/profiles/urls";
import type { MemberContactLine } from "~/lib/profiles/memberContact";
import type { RecipientDetails } from "~/lib/profiles/recipientDetails";

import { common, labelWords, profile as profileText, profilePages } from "@caretook/data/i18n";
import { insuranceRank } from "@caretook/data/labels/profiles";
import { Pencil } from "lucide-react";
import { ContactLines } from "~/components/contact";
import { Badge, Button, EmptyState, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { memberContactLines } from "~/lib/profiles/memberContact";
import { insuranceCall, plansByRank, planTitle } from "~/lib/profiles/recipientDetails";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useOnline } from "~/lib/sync/useOnline";
import { PROFILE_SHEET_STATE } from "./profileSheet";

// The writers' sections: the recipient's Contact (phones with
// call and text, email) and Insurance (each plan by rank,
// with a call action), from the synced details row. The page shows them only
// to owners, admins and caretakers; a viewer's device never has the data.

/** The recipient's phones and email, as links. */
export function ContactSection({
  groupId,
  name,
  details,
  canEdit,
}: {
  groupId: string;
  name: string;
  details: RecipientDetails;
  canEdit: boolean;
}) {
  const t = useText(profilePages);
  const lines = memberContactLines(name, { ...details, address: null }, useWords());
  return (
    <Section
      id="contact"
      title={t("sections.contact")}
      actions={canEdit && <EditSheetLink groupId={groupId} sheet="contact" label={t("edit.contact")} />}
    >
      {lines.length ? (
        <ContactLines lines={lines} data-recipient-contact="" />
      ) : (
        <EmptyState>{t("empty.contact")}</EmptyState>
      )}
    </Section>
  );
}

/** Each insurance plan, primary first: its insurer and plan, member ID, group number and a call action. */
export function InsuranceSection({
  groupId,
  details,
  canEdit,
}: {
  groupId: string;
  details: RecipientDetails;
  canEdit: boolean;
}) {
  const t = useText(profilePages);
  const words = useWords();
  const plans = plansByRank(details.insurance);
  return (
    <Section
      id="insurance"
      title={t("sections.insurance")}
      actions={canEdit && <EditSheetLink groupId={groupId} sheet="insurance" label={t("edit.insurance")} />}
    >
      {plans.length ? (
        <ul className="divide-base-300 divide-y">
          {plans.map((plan) => {
            const call = insuranceCall(plan, words);
            const phoneLine: MemberContactLine[] =
              call && plan.phone
                ? [{ field: "phones", action: call, text: plan.phone.trim(), caption: null, sms: null }]
                : [];
            return (
              <li
                key={plan.id || planTitle(plan)}
                className="space-y-1 py-3 first:pt-0 last:pb-0"
                data-plan={plan.rank}
              >
                <p className="flex flex-wrap items-center gap-2">
                  <Badge>{labelWords({ insuranceRank }, plan.rank, words)}</Badge>
                  <span className="font-medium" data-plan-title="">
                    {planTitle(plan)}
                  </span>
                </p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                  <dt className="text-muted">{t("insurance.memberId")}</dt>
                  <dd className="font-mono break-all" data-member-id="">
                    {plan.memberId}
                  </dd>
                  {plan.groupNumber && (
                    <>
                      <dt className="text-muted">{t("insurance.groupNumber")}</dt>
                      <dd className="font-mono break-all" data-group-number="">
                        {plan.groupNumber}
                      </dd>
                    </>
                  )}
                </dl>
                <ContactLines lines={phoneLine} data-plan-phone="" />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState>{t("empty.insurance")}</EmptyState>
      )}
    </Section>
  );
}

/** A section's Edit: a link to its sheet online; offline a disabled button that says why. */
export function EditSheetLink({
  groupId,
  sheet,
  label,
}: {
  groupId: string;
  sheet: ProfileSheet;
  label: string;
}) {
  const online = useOnline();
  const actions = useText(common);
  const shared = useText(profileText);
  const noteId = `profile-${sheet}-offline`;
  if (!online)
    return (
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <Button
          variant="outlined"
          size="sm"
          icon={Pencil}
          disabled
          aria-label={label}
          aria-describedby={noteId}
          data-edit-sheet={sheet}
        >
          {actions("actions.edit")}
        </Button>
        <p id={noteId} className="text-muted max-w-40 text-xs" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      </div>
    );
  return (
    <Button
      to={appUrls.profile(groupId, sheet)}
      state={PROFILE_SHEET_STATE}
      prefetch="render"
      preventScrollReset
      variant="outlined"
      size="sm"
      icon={Pencil}
      className="shrink-0"
      aria-label={label}
      data-edit-sheet={sheet}
    >
      {actions("actions.edit")}
    </Button>
  );
}
