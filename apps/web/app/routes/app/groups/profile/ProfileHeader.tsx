import type { RecipientProfile } from "~/lib/profiles/profile.sync";

import { common, profile as profileText, profilePages } from "@caretook/data/i18n";
import { Pencil } from "lucide-react";
import { PagePrint } from "~/components/print/controls";
import { Button, DetailHeader, UserAvatar } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { ageText, birthdayText } from "~/lib/profiles/recipientDisplay";
import { useOnline } from "~/lib/sync/useOnline";
import { PROFILE_SHEET_STATE } from "./profileSheet";
import { canEditRecipient } from "@caretook/data/domain";

/**
 * The profile's heading (`DetailHeader`): the recipient's avatar, the name
 * everyone uses, the full name when a preferred one is set, the birthday and
 * age (on the recipient's own day), Print for every member (a menu of the
 * care booklet's profile sheets, one each, which open offline too), and, for
 * writers, Edit (online only; offline it says why it's disabled).
 */
const PROFILE_SHEETS = ["front", "routine", "emergency", "contacts"] as const;

export function ProfileHeader({ profile }: { profile: RecipientProfile }) {
  const group = useGroup();
  const t = useText(profilePages);
  const words = useWords();
  const language = useLanguage();
  const age = ageText(profile.dateOfBirth, profile.timeZone, new Date(), words);
  const born = profile.dateOfBirth ? birthdayText(profile.dateOfBirth, undefined, language) : null;
  const fullName = profile.preferredName && profile.name !== profile.preferredName ? profile.name : null;
  const editable = canEditRecipient(group.role, "basics");
  return (
    <DetailHeader
      data-profile-header=""
      media={<UserAvatar name={profile.displayName} size="lg" />}
      title={profile.displayName}
      details={
        (fullName || born || age) && (
          <>
            {fullName && <p data-full-name="">{fullName}</p>}
            {(born || age) && (
              <p className="text-base-content" data-birthday="">
                {[born && t("header.born", { date: born }), age].filter(Boolean).join(" · ")}
              </p>
            )}
          </>
        )
      }
      actions={
        <div className="flex flex-wrap items-start justify-end gap-2">
          <PagePrint sheets={PROFILE_SHEETS} each />
          {editable && <EditBasics groupId={group.id} />}
        </div>
      }
    />
  );
}

function EditBasics({ groupId }: { groupId: string }) {
  const online = useOnline();
  const t = useText(profilePages);
  const shared = useText(profileText);
  const actions = useText(common);
  if (!online)
    return (
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <Button
          variant="outlined"
          size="sm"
          icon={Pencil}
          disabled
          aria-label={t("edit.profile")}
          aria-describedby="profile-edit-offline"
          data-edit-basics=""
        >
          {actions("actions.edit")}
        </Button>
        <p id="profile-edit-offline" className="text-muted max-w-40 text-xs" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      </div>
    );
  return (
    <Button
      to={appUrls.profile(groupId, "basics")}
      state={PROFILE_SHEET_STATE}
      prefetch="render"
      preventScrollReset
      variant="outlined"
      size="sm"
      icon={Pencil}
      className="shrink-0"
      aria-label={t("edit.profile")}
      data-edit-basics=""
    >
      {actions("actions.edit")}
    </Button>
  );
}
