import type { HomeAddressRow } from "~/lib/profiles/homeAddress.sync";
import type { RecipientProfile } from "~/lib/profiles/profile.sync";

import { canEditRecipient, canReadRecipient } from "@caretook/data/domain";
import { profile as profileText, profilePages } from "@caretook/data/i18n";
import { ContactLines } from "~/components/contact";
import { Fact, Facts } from "~/components/facts";
import { EmptyState, Section, TEXT_CAP } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useHomeAddress } from "~/lib/profiles/homeAddress.sync";
import { PROFILE_ANCHORS } from "~/lib/profiles/urls";
import { memberContactLines } from "~/lib/profiles/memberContact";
import { basicLines, routineLines } from "~/lib/profiles/recipientDisplay";
import { timeZoneLabel } from "../settings/groupSettings";
import { EditSheetLink } from "./DetailsSections";

// The profile's sections every member sees: the medical basics, where
// they live, the note for helpers and the daily routine. Each is a titled band (`Section`, `data-section`), like the
// writers' sections after them.

/** Code status, blood type, language and pronouns: each only when set. */
export function BasicsSection({ profile }: { profile: RecipientProfile }) {
  const t = useText(profilePages);
  const words = useWords();
  const lines = basicLines(profile, words);
  return (
    <Section id="basics" title={t("sections.basics")}>
      {lines.length ? (
        <Facts>
          {lines.map((line) => (
            <Fact key={line.id} data-basic={line.id} label={line.label}>
              {line.spoken ? (
                <>
                  <span aria-hidden="true">{line.value}</span>
                  <span className="sr-only">{line.spoken}</span>
                </>
              ) : (
                line.value
              )}
            </Fact>
          ))}
        </Facts>
      ) : (
        <EmptyState>{t("empty.basics")}</EmptyState>
      )}
    </Section>
  );
}

/**
 * Where the recipient lives: City, State and the time zone, each only when
 * set; writers edit them in the sheet. Once a street or ZIP is saved, every
 * member sees the whole address as one map link in place of City and State.
 */
export function LocationSection({ addressRows }: { addressRows: HomeAddressRow[] }) {
  const t = useText(profilePages);
  const words = useWords();
  const { id: groupId, role, recipient } = useGroup();
  const { street, zip, text } = useHomeAddress(groupId, addressRows);
  const address =
    canReadRecipient(role, "homeAddress") && (street || zip)
      ? memberContactLines(recipient?.displayName ?? "", { phones: null, email: null, address: text }, words)
      : [];
  const place = [
    { id: "city", label: t("location.city"), value: recipient?.home?.city },
    { id: "state", label: t("location.state"), value: recipient?.home?.state },
  ];
  const lines = [
    ...(address.length ? [] : place),
    {
      id: "timeZone",
      label: t("location.timeZone"),
      value: recipient?.timeZone && timeZoneLabel(recipient.timeZone),
    },
  ].filter((line) => line.value);
  return (
    <Section
      id="location"
      anchor={PROFILE_ANCHORS.location}
      title={t("sections.location")}
      actions={
        canEditRecipient(role, "identity") && (
          <EditSheetLink groupId={groupId} sheet="location" label={t("edit.location")} />
        )
      }
    >
      {address.length || lines.length ? (
        <Facts>
          {address.length > 0 && (
            <Fact data-location="address" label={t("location.address")} wide>
              <ContactLines lines={address} />
            </Fact>
          )}
          {lines.map((line) => (
            <Fact key={line.id} data-location={line.id} label={line.label}>
              {line.value}
            </Fact>
          ))}
        </Facts>
      ) : (
        <EmptyState>{t("empty.location")}</EmptyState>
      )}
    </Section>
  );
}

/** The note for helpers ("hard of hearing on the left; uses a walker"), as written. */
export function NoteSection({ profile, canEdit }: { profile: RecipientProfile; canEdit: boolean }) {
  const t = useText(profilePages);
  if (!profile.notes && !canEdit) return null;
  return (
    <Section
      id="note"
      title={t("sections.note")}
      actions={canEdit && <EditSheetLink groupId={profile.groupId} sheet="note" label={t("edit.note")} />}
    >
      {profile.notes ? (
        <p className={`whitespace-pre-line ${TEXT_CAP}`} data-note="">
          {profile.notes}
        </p>
      ) : (
        <EmptyState>{t("empty.note")}</EmptyState>
      )}
    </Section>
  );
}

/**
 * The daily routine (meals, mobility, sleep, likes, dislikes): each filled
 * field under its label, as written. Empty, only writers see it, with what to add.
 */
export function RoutineSection({ profile, canEdit }: { profile: RecipientProfile; canEdit: boolean }) {
  const words = useWords();
  const t = words.of(profileText);
  const pages = words.of(profilePages);
  const lines = routineLines(profile, words);
  if (!lines.length && !canEdit) return null;
  return (
    <Section
      id="routine"
      title={t("routine.title")}
      actions={
        canEdit && <EditSheetLink groupId={profile.groupId} sheet="routine" label={pages("edit.routine")} />
      }
    >
      {lines.length ? (
        <dl className="space-y-3">
          {lines.map((line) => (
            <div key={line.id} data-routine={line.id}>
              <dt className="text-muted text-sm">{line.label}</dt>
              <dd className={`whitespace-pre-line ${TEXT_CAP}`}>{line.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <EmptyState>{t("routine.empty")}</EmptyState>
      )}
    </Section>
  );
}
