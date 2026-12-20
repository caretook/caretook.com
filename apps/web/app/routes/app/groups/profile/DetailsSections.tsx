import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { InsurancePlan } from "@caretook/data/schema";
import type { ProfileSheet } from "~/lib/profiles/urls";
import type { MemberContactLine } from "~/lib/profiles/memberContact";
import type { RecipientDetails } from "~/lib/profiles/recipientDetails";

import { common, labelWords, profile as profileText, profilePages } from "@caretook/data/i18n";
import { insuranceRank } from "@caretook/data/labels/profiles";
import { DETAILS_LIMITS } from "@caretook/data/schema";
import { ChevronRight, Pencil, Plus } from "lucide-react";
import { Link } from "react-router";
import { ContactLines } from "~/components/contact";
import { Badge, Button, EmptyState, ICON, List, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { RichText } from "~/lib/i18n/RichText";
import { memberContactLines } from "~/lib/profiles/memberContact";
import { insuranceCall, plansByRank, planTitle } from "~/lib/profiles/recipientDetails";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useOnline } from "~/lib/sync/useOnline";
import { PROFILE_SHEET_STATE } from "./profileSheet";

// The writers' sections: the recipient's Contact (phones with
// call and text, email) and Insurance (each plan by rank,
// opening its own sheet, with a call action), from the synced details row. The page shows them only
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

/**
 * Each insurance plan, primary first: its insurer and plan, member ID, group
 * number and a call action. For those who may edit, online, a plan opens its
 * sheet, and Add opens an empty one (six plans is the most).
 */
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
  const online = useOnline();
  const plans = plansByRank(details.insurance);
  return (
    <Section
      id="insurance"
      title={t("sections.insurance")}
      actions={
        canEdit && (
          <SheetLink
            id="insurance"
            to={appUrls.newInsurancePlan(groupId)}
            icon={Plus}
            off={
              plans.length >= DETAILS_LIMITS.insurance
                ? t("insurance.most", { limit: DETAILS_LIMITS.insurance })
                : undefined
            }
            data-add-plan=""
          >
            <RichText
              of={profilePages}
              k="insurance.addShort"
              parts={{ hidden: <span className="sr-only" /> }}
            />
          </SheetLink>
        )
      }
    >
      {plans.length ? (
        <List data-plans="">
          {plans.map((plan) => (
            <PlanRow
              key={plan.id || planTitle(plan)}
              plan={plan}
              to={canEdit && online && plan.id ? appUrls.insurancePlan(groupId, plan.id) : undefined}
            />
          ))}
        </List>
      ) : (
        <EmptyState>{t("empty.insurance")}</EmptyState>
      )}
    </Section>
  );
}

/** A plan's row: with `to`, a link stretched over it to its sheet; the call stays a link of its own. */
function PlanRow({ plan, to }: { plan: InsurancePlan; to: string | undefined }) {
  const t = useText(profilePages);
  const words = useWords();
  const call = insuranceCall(plan, words);
  const phoneLine: MemberContactLine[] =
    call && plan.phone
      ? [{ field: "phones", action: call, text: plan.phone.trim(), caption: null, sms: null }]
      : [];
  const title = (
    <>
      <Badge>{labelWords({ insuranceRank }, plan.rank, words)}</Badge>
      <span className="font-medium wrap-break-word" data-plan-title="">
        {planTitle(plan)}
      </span>
    </>
  );
  const titleLook = "flex flex-wrap items-center gap-2";
  return (
    <li
      className={`flex items-center gap-2 px-3 py-3 ${to ? "motion-colors hover:bg-base-200 relative" : ""}`}
      data-plan={plan.rank}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {to ? (
          <Link
            to={to}
            state={PROFILE_SHEET_STATE}
            prefetch="render"
            preventScrollReset
            className={`${titleLook} outline-none before:absolute before:inset-0 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2`}
          >
            {title}
          </Link>
        ) : (
          <p className={titleLook}>{title}</p>
        )}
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
        {phoneLine.length > 0 && (
          <div className="relative z-10 w-fit">
            <ContactLines lines={phoneLine} data-plan-phone="" />
          </div>
        )}
      </div>
      {to && <ChevronRight className={`text-faint ${ICON} shrink-0`} aria-hidden="true" />}
    </li>
  );
}

/** A section's Edit: its sheet's link. */
export function EditSheetLink({
  groupId,
  sheet,
  label,
}: {
  groupId: string;
  sheet: ProfileSheet;
  label: string;
}) {
  const actions = useText(common);
  return (
    <SheetLink
      id={sheet}
      to={appUrls.profile(groupId, sheet)}
      icon={Pencil}
      label={label}
      data-edit-sheet={sheet}
    >
      {actions("actions.edit")}
    </SheetLink>
  );
}

/**
 * A section's button to a sheet that saves online: a link while there's a
 * connection; offline (or while `off` says why not) a disabled button with
 * the reason under it.
 */
function SheetLink({
  id,
  to,
  icon,
  label,
  off,
  children,
  ...data
}: {
  /** Unique on the page: names the reason's line. */
  id: string;
  to: string;
  icon: LucideIcon;
  /** Its accessible name, when the text alone is too short. */
  label?: string;
  /** Why it can't be used now, with a connection. */
  off?: string;
  children: ReactNode;
  [data: `data-${string}`]: string;
}) {
  const online = useOnline();
  const shared = useText(profileText);
  const noteId = `profile-${id}-off`;
  const look = { variant: "outlined", size: "sm", icon, "aria-label": label, ...data } as const;
  if (!online || off)
    return (
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <Button {...look} disabled aria-describedby={noteId}>
          {children}
        </Button>
        <p
          id={noteId}
          className="text-muted max-w-40 text-xs"
          {...(!online && { "data-needs-connection": "" })}
        >
          {online ? off : shared("needsConnection")}
        </p>
      </div>
    );
  return (
    <Button
      {...look}
      to={to}
      state={PROFILE_SHEET_STATE}
      prefetch="render"
      preventScrollReset
      className="shrink-0"
    >
      {children}
    </Button>
  );
}
