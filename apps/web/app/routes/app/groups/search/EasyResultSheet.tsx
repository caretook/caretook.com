import type { ReactNode } from "react";
import type { LocalMedication } from "~/lib/medications/medications.sync";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";
import type { ProviderResult, SearchPageData } from "./loadSearch";
import type { GroupPerson } from "~/lib/providers/peopleList";
import type { HomePlace } from "~/lib/providers/providerDirectory";
import type { EasyOpenedRef } from "./useEasyOpened";

import { MedicationTypeIcon } from "~/components/medications";
import { MemberAvatar } from "~/components/members";
import {
  ContactDetails,
  homeContact,
  HomeIcon,
  memberContact,
  ProviderTypeIcon,
} from "~/components/providers";
import { Button, Sheet } from "~/components/ui";
import { common, labelWords, providerParts, search } from "@caretook/data/i18n";
import { conditionStatus } from "@caretook/data/labels/conditions";
import { medicationStatus } from "@caretook/data/labels/medications";
import { providerType } from "@caretook/data/labels/providers";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { sinceDate } from "~/lib/profiles/conditions";
import { contactDetails } from "~/lib/providers/contactActions";
import { useEasyOpened } from "./useEasyOpened";
import type { SchedulePass } from "@caretook/data/schema";
import { medicationSummaryLine, medicationTitle } from "@caretook/data/schema";

/** A provider, medication or condition result an easy role opened. */
export type EasyOpened =
  | { type: "provider"; provider: ProviderResult }
  | { type: "medication"; medication: LocalMedication }
  | { type: "condition"; condition: LocalCondition };

/** One fact: a label over its value. */
function Fact({ label, line, children }: { label: string; line: string; children: ReactNode }) {
  return (
    <div data-easy-fact={line}>
      <dt className="text-muted text-sm">{label}</dt>
      <dd className="font-medium break-words whitespace-pre-line">{children}</dd>
    </div>
  );
}

function ProviderFacts({ provider }: { provider: ProviderResult }) {
  const t = useText(search);
  const words = useWords();
  const role = [labelWords({ providerType }, provider.type, words), provider.specialty, provider.placeNames]
    .filter(Boolean)
    .join(" · ");
  const details = contactDetails(provider, words);
  return (
    <>
      {/* The one provider icon (B-2510): type color, Primary's star. */}
      <div className="flex items-start gap-3">
        <ProviderTypeIcon
          type={provider.type}
          past={provider.status === "past"}
          primary={provider.isPrimary}
        />
        <dl className="min-w-0 flex-1 space-y-3">
          <Fact label={t("easy.who")} line="role">
            {provider.status === "past" ? t("easy.whoPast", { role }) : role}
          </Fact>
        </dl>
      </div>
      {details.length > 0 && <ContactDetails details={details} />}
    </>
  );
}

function MedicationFacts({
  medication,
  passes,
}: {
  medication: LocalMedication;
  passes: readonly SchedulePass[];
}) {
  const t = useText(search);
  const words = useWords();
  const summary = medicationSummaryLine(medication, passes, words);
  // The one medication icon (B-2510): type color and sub-pill.
  return (
    <div className="flex items-start gap-3">
      <MedicationTypeIcon type={medication.type} muted={medication.status !== "current"} />
      <dl className="min-w-0 flex-1 space-y-3">
        {summary && (
          <Fact label={t("easy.schedule")} line="schedule">
            {keepUnits(summary)}
          </Fact>
        )}
        {medication.status !== "current" && (
          <Fact label={t("easy.status")} line="status">
            {labelWords({ medicationStatus }, medication.status, words)}
          </Fact>
        )}
      </dl>
    </div>
  );
}

function ConditionFacts({ condition }: { condition: LocalCondition }) {
  const t = useText(search);
  const words = useWords();
  const since = sinceDate(condition, words);
  return (
    <dl className="space-y-3">
      <Fact label={t("easy.status")} line="status">
        {labelWords({ conditionStatus }, condition.status, words)}
      </Fact>
      {since && (
        <Fact label={t("easy.since")} line="since">
          {since}
        </Fact>
      )}
      {condition.note && (
        <Fact label={t("easy.note")} line="note">
          {condition.note}
        </Fact>
      )}
    </dl>
  );
}

const titleOf = (opened: EasyOpened) =>
  opened.type === "provider"
    ? opened.provider.name
    : opened.type === "medication"
      ? keepUnits(medicationTitle(opened.medication))
      : opened.condition.name;

/**
 * What an easy role sees when they open a provider, medication or condition
 * from search: a read-only sheet over the search page with its key facts (a
 * provider's role and contact links, to call or get directions; a
 * medication's dose and schedule; a condition's status, since and note), and
 * no way onward into a section they can't use. It reads the row live, so
 * another member's edit shows here, and a delete says it's gone. Done closes
 * it.
 */
export function EasyResultSheet({
  openedRef,
  groupId,
  data,
  passes,
  onClose,
}: {
  openedRef: EasyOpenedRef;
  groupId: string;
  /** The page's results: the row until the live read answers. */
  data: SearchPageData;
  /** The group's passes: a medication's schedule reads by pass name. */
  passes: readonly SchedulePass[];
  onClose: () => void;
}) {
  const t = useText(search);
  const opened = useEasyOpened(groupId, openedRef, data);
  return (
    <ReadOnlySheet
      type={openedRef.type}
      title={opened ? titleOf(opened) : t(`easy.goneTitle.${openedRef.type}`)}
      gone={!opened}
      onClose={onClose}
    >
      {opened?.type === "provider" && <ProviderFacts provider={opened.provider} />}
      {opened?.type === "medication" && <MedicationFacts medication={opened.medication} passes={passes} />}
      {opened?.type === "condition" && <ConditionFacts condition={opened.condition} />}
    </ReadOnlySheet>
  );
}

/**
 * The care recipient's home as an easy role reads it: the same sheet, with
 * its address and directions. `home` is live, and null once it has no street.
 */
export function EasyHomeSheet({ home, onClose }: { home: HomePlace | null; onClose: () => void }) {
  const t = useText(search);
  const kind = useText(providerParts)("home.kind");
  const words = useWords();
  return (
    <ReadOnlySheet type="home" title={home?.name ?? t("easy.goneTitle.home")} gone={!home} onClose={onClose}>
      {home && (
        <>
          <div className="flex items-center gap-3">
            <HomeIcon />
            <p className="font-medium">{kind}</p>
          </div>
          <ContactDetails details={contactDetails(homeContact(home), words)} />
        </>
      )}
    </ReadOnlySheet>
  );
}

/**
 * A member as an easy role reads them: who they are here and what the group
 * sees of their contact details. `person` is live, and null once they've left.
 */
export function EasyMemberSheet({ person, onClose }: { person: GroupPerson | null; onClose: () => void }) {
  const t = useText(search);
  const words = useWords();
  const details = person ? contactDetails(memberContact(person), words) : [];
  return (
    <ReadOnlySheet
      type="member"
      title={person?.name ?? t("easy.goneTitle.member")}
      gone={!person}
      onClose={onClose}
    >
      {person && (
        <>
          <div className="flex items-start gap-3">
            <MemberAvatar userId={person.id} name={person.name} image={person.image} size="lg" />
            <dl className="min-w-0 flex-1 space-y-3">
              <Fact label={t("easy.who")} line="role">
                {person.about}
              </Fact>
            </dl>
          </div>
          {details.length > 0 && <ContactDetails details={details} />}
        </>
      )}
    </ReadOnlySheet>
  );
}

/** The sheet's frame: its title, what it's on or that it's gone, and Done. */
function ReadOnlySheet({
  type,
  title,
  gone,
  onClose,
  children,
}: {
  type: EasyOpenedRef["type"] | "home" | "member";
  title: string;
  gone: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useText(search);
  const tCommon = useText(common);
  return (
    <Sheet isOpen onOpenChange={(open) => !open && onClose()} title={title}>
      <div className="space-y-4 pt-2" data-easy-sheet={type} data-gone={gone ? "" : undefined}>
        {gone && <p>{t(`easy.gone.${type}`)}</p>}
        {children}
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            {tCommon("actions.done")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
