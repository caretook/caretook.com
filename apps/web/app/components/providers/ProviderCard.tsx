import type { ReactNode } from "react";
import type { Words } from "@caretook/data/i18n";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { labelWords, providerShell, shellText } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { isPlaceType } from "@caretook/data/schema";
import { ContactActions } from "./ContactActions";
import { ContactName, ContactRow } from "./ContactRow";
import { ProviderTypeIcon } from "./ProviderTypeIcon";
import { QuickTags } from "~/components/tags";
import { Badge, STATUS_TONE } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { listActions } from "~/lib/providers/contactActions";
import { kindSet } from "~/lib/providers/providerText";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";

type DataHooks = { [attr: `data-${string}`]: string | undefined };
type CardTag = { id: string; name: string; color?: string | null };

const NO_TAGS: readonly CardTag[] = [];

export type ProviderCardProps = {
  provider: LocalProvider;
  /** Full: what they are, the contact line and the tags under the name. Condensed: the name and a quiet word, then a line of badges, tags and actions when there are any. */
  look: "full" | "condensed";
  /** Full's details line: its practice's name, after the type and specialty. */
  places?: string | null;
  /** Full's details line in place of "type · specialty · practice" (search's, marked). */
  details?: ReactNode;
  /** The name as shown (search's, marked); the provider's name when left out. */
  title?: ReactNode;
  /** Left out, the name links to their page; a callback, it's a button (an easy role's sheet); null, plain text. */
  open?: (() => void) | null;
  /** Deleted since: greyed "Removed provider" (never its name or `title`), with no link, badges, tags, contact or actions. */
  removed?: boolean;
  /** A quiet line above the name ("Prescriber", "Pharmacy"). */
  label?: ReactNode;
  /** Full's contact line under the details (the directory's `ProviderRowContact`). */
  contact?: ReactNode;
  /** Contact actions: at full's row's end, at condensed's second line's; condensed's default is `listActions`. */
  actions?: ReactNode;
  /** A control at the very end, above the stretched link (a todo link's Remove). */
  trailing?: ReactNode;
  /** Its tags, from the list's one `useGroupRecordTags` query. */
  tags?: readonly CardTag[];
  /** Chips only, whoever's looking (the easy roles' search). */
  tagsReadOnly?: boolean;
  /** Full's extra lines under the contact line (search's notes snippet). */
  children?: ReactNode;
} & DataHooks;

/**
 * One provider as a row of a list, the same in the directory, search and on
 * a medication's page: the type icon, the name stretched
 * over the row so the whole row opens them, the icon in its type's color with
 * a star on its corner for Primary (B-2510), the Past badge, and
 * their tags as `QuickTags` (two chips, then "+N"; × and Add tag for whoever
 * may tag it). Everything that acts (contact, tags, `trailing`) sits above
 * the stretched name. A past or removed provider is muted.
 *
 * The frame is the shared `ContactRow`. Condensed, the quiet word beside the
 * name is their specialty, else their kind (none when it isn't set). Under a
 * `label` (a record's own page, not a long list) the label says what they
 * are, so only a specialty shows, and the name is never cut: it wraps.
 */
export function ProviderCard({
  provider,
  look,
  places,
  details,
  title,
  open,
  removed = false,
  label,
  contact,
  actions,
  trailing,
  tags,
  tagsReadOnly = true,
  children,
  ...data
}: ProviderCardProps) {
  const t = useText(shellText);
  const words = useWords();
  const past = provider.status === "past";
  const condensed = look === "condensed";
  const typeLabel = labelWords({ providerType }, provider.type, words);
  const detailText = [typeLabel, provider.specialty, places].filter(Boolean).join(" · ");
  const kind = !label && kindSet(provider.type) ? typeLabel : null;
  return (
    <ContactRow
      look={look}
      label={label}
      mark={
        <ProviderTypeIcon
          type={provider.type}
          past={past}
          removed={removed}
          primary={provider.isPrimary}
          className={condensed ? "size-8" : undefined}
        />
      }
      name={
        removed ? (
          <span className="text-faint min-w-0 shrink truncate" data-provider-name>
            {t("removedProvider")}
          </span>
        ) : (
          <ContactName
            to={open === undefined ? appUrls.provider(provider.groupId, provider.id) : undefined}
            open={open ?? undefined}
            muted={past}
            whole={condensed && !!label}
          >
            {title ?? provider.name}
          </ContactName>
        )
      }
      quiet={removed ? null : provider.specialty || kind}
      details={removed ? typeLabel : (details ?? detailText)}
      badges={!removed && <Badges past={past} />}
      tags={
        !removed && (
          <QuickTags
            target="provider"
            recordId={provider.id}
            label={provider.name}
            createdBy={provider.createdBy}
            max={ROW_CHIPS}
            tags={tags ?? NO_TAGS}
            readOnly={tagsReadOnly}
            className={condensed ? "min-w-0" : "mt-0.5"}
          />
        )
      }
      actions={
        removed ? null : condensed && actions === undefined ? defaultActions(provider, words) : actions
      }
      trailing={trailing}
      data-provider-id={provider.id}
      {...data}
    >
      {!removed && contact}
      {children}
    </ContactRow>
  );
}

/** The list's own actions (`listActions`), or nothing when there's no one to call and nowhere to go. */
const defaultActions = (provider: LocalProvider, words: Words) => {
  const actions = listActions(provider, { place: isPlaceType(provider.type) }, words);
  return actions.length ? <ContactActions actions={actions} /> : null;
};

function Badges({ past }: { past: boolean }) {
  const shell = useText(providerShell);
  return (
    <>
      {past && (
        <Badge tone={STATUS_TONE.past} className="shrink-0" data-marker="">
          {shell("past")}
        </Badge>
      )}
    </>
  );
}
