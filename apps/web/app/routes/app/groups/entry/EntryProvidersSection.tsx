import type { ListChip } from "~/components/ui";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";
import type { PendingProviderRow } from "~/lib/timeline/entryPage.sync";
import type { EntryPeopleProps } from "./people/usePeopleSheet";
import type { PendingProviders } from "./people/useSheetRemovals";

import { entryMembers as entryMembersText, entrySections as sectionText } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { ProviderTypeIcon } from "~/components/providers";
import { ChipGroup, ChipList, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { formatList } from "~/lib/core/format";
import { useGroup } from "~/lib/app-shell/group";
import { contactRow } from "~/lib/providers/contactRow";
import { chipLabel } from "~/lib/providers/entryProvidersText";
import { entryProvidersQuery, linkProvider, toProviders } from "~/lib/providers/providers.sync";
import { useProviderSuggestions } from "~/lib/providers/providerSuggestions.sync";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync, useLiveQuery } from "~/lib/sync";
import { pendingProvidersQuery } from "~/lib/timeline/entryPage.sync";
import { EntrySection } from "./EntrySection";
import { usePlaceFill } from "./usePlaceFill";

const NO_PENDING: PendingProviderRow[] = [];

/** The linked providers before the first read: no suggestions until it's known that there are none. */
const NOT_READ_YET: ProviderRow[] = [];

/**
 * The entry page's linked contacts (`data-region="with"`), titled by
 * `contactRow`: Seeing on an event, About on a note or lab results. Every
 * linked provider is a chip with their type's icon that
 * opens their page (a deleted one is greyed "Removed contact", and not a
 * link); writers link and take them off with Manage contacts in the page's ⋯
 * menu. While nothing is linked,
 * writers also get up to 5 suggested providers (named in the title or text,
 * working at the event's place, linked to entries with this title before, or
 * linked recently), each linked
 * in one tap, which fills an event's empty place too (`usePlaceFill`); on a
 * draft that saves it first (`ensureStored`), and the editor stays
 * where it is. Viewers see the chips only. With nothing linked and nothing suggested,
 * the section isn't shown.
 * Closed, it shows each linked provider's type icon and a count, or "None" and
 * how many are suggested; a place chosen while the page is open, with people who
 * work there, opens it, so the choice shows who to add.
 */
export function EntryProvidersSection({
  groupId,
  canWrite,
  title,
  place,
  entry,
  pending,
  ensureStored,
}: EntryPeopleProps & {
  /** A draft's providers, shown as linked until it's saved. */
  pending: PendingProviders;
  groupId: string;
  canWrite: boolean;
  /** The title as it is now (typed or saved), for suggestions. */
  title: string | null;
  /** An event's stored place: who works there is suggested. */
  place: string | null;
}) {
  const t = useText(entryMembersText);
  const text = useText(sectionText);
  const words = useWords();
  const query = entryProvidersQuery(entry.id);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NOT_READ_YET);
  const { ids } = pending;
  const pendingQuery = pendingProvidersQuery(groupId, ids);
  const pendingRows = useLiveQuery<PendingProviderRow>(pendingQuery.sql, pendingQuery.params, NO_PENDING);
  const stored = useMemo(() => toProviders(rows), [rows]);
  const waiting = useMemo(() => (ids.length ? toProviders(pendingRows) : []), [ids, pendingRows]);
  const linked = stored.length ? stored : waiting;
  // The easy roles can't open a provider's page: their chips are names.
  const { easyRole } = useGroup();
  const [error, setError] = useState<string | null>(null);
  const filled = usePlaceFill();
  const suggesting = canWrite && linked.length === 0;
  // Only while nothing is linked: no suggesting on every key typed in the title.
  const { suggested, staffed } = useProviderSuggestions({
    groupId,
    entryId: entry.id,
    title: suggesting ? title : null,
    place: suggesting ? place : null,
  });
  // The place there was as the page opened: only one chosen since opens the section.
  const [placeBefore] = useState(place);

  const link = async (providerId: string) => {
    if (!(await ensureStored())) return setError(text("providers.notSaved"));
    const res = await linkProvider(getSync(), entry.id, providerId);
    setError(res.ok ? null : res.error);
    if (res.ok) await filled?.(providerId);
  };

  // Nothing until the links are read, so "None" never flashes before them.
  if (rows === NOT_READ_YET && waiting.length === 0) return null;

  const chips: ListChip[] = linked.map((provider) => ({
    id: provider.id,
    label: chipLabel(provider, words),
    to: provider.deletedAt || easyRole ? null : appUrls.provider(groupId, provider.id),
    muted: !!provider.deletedAt,
    leading: (
      <ProviderTypeIcon
        type={provider.type}
        removed={!!provider.deletedAt}
        primary={provider.isPrimary}
        decorative
        className="size-6"
      />
    ),
  }));

  return (
    <EntrySection
      region="with"
      title={t(`sections.${contactRow(entry.kind)}`)}
      empty={chips.length === 0}
      summary={
        linked.length > 0 ? (
          <ProviderIcons linked={linked} names={chips.map((chip) => chip.label)} />
        ) : (
          suggesting &&
          suggested.length > 0 && (
            <span className="text-muted">{t("sections.suggested", { count: suggested.length })}</span>
          )
        )
      }
      showEmpty={suggesting && suggested.length > 0}
      offering={staffed && place !== placeBefore}
    >
      {chips.length > 0 && <ChipList label={text("providers.linked")} chips={chips} />}
      {suggesting && <ProviderSuggestions suggested={suggested} onPick={(id) => void link(id)} />}
      {error && <Message tone="error">{error}</Message>}
    </EntrySection>
  );
}

/**
 * Below `sm` the suggestions stay on one row that scrolls sideways (no
 * scrollbar; the end fades while more chips are off screen), so they never
 * push the editor down more than one row. From `sm` they wrap as before.
 */
const PHONE_ROW =
  "max-sm:min-w-0 max-sm:flex-1 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:py-0.5 max-sm:pr-8 max-sm:[scrollbar-width:none] max-sm:[&>li]:shrink-0 max-sm:[mask-image:linear-gradient(to_left,transparent,black_2rem)]";

/** The closed section's line: the linked providers' type icons (a few), named for screen readers, and a count. */
function ProviderIcons({ linked, names }: { linked: readonly LocalProvider[]; names: string[] }) {
  return (
    <span className="inline-flex items-center gap-1.5" data-provider-count>
      <span className="flex -space-x-1.5">
        {linked.slice(0, 3).map((provider) => (
          <ProviderTypeIcon
            key={provider.id}
            type={provider.type}
            removed={!!provider.deletedAt}
            primary={provider.isPrimary}
            decorative
            className="ring-base-100 size-6 ring-2"
          />
        ))}
      </span>
      <span className="sr-only">{formatList(names)}</span>
      <span className="font-semibold tabular-nums">{linked.length}</span>
    </span>
  );
}

/** One-tap suggestions while nothing is linked: a list of chips, each named "Link <name>". */
function ProviderSuggestions({
  suggested,
  onPick,
}: {
  suggested: readonly LocalProvider[];
  onPick: (providerId: string) => void;
}) {
  const t = useText(sectionText);
  if (suggested.length === 0) return null;
  return (
    <div className="flex items-center gap-1.5 sm:flex-wrap" data-provider-suggestions>
      <span className="text-muted shrink-0 text-sm">{t("providers.suggested")}</span>
      <ChipGroup
        label={t("providers.suggestedList")}
        className={PHONE_ROW}
        actions={suggested.map((p) => ({ id: p.id, label: p.name, onPress: () => onPick(p.id) }))}
      />
    </div>
  );
}
