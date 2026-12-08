import type { ProviderStatus, ProviderType } from "@caretook/data/schema";

import type { OtherGroupProviders } from "./fromGroups";

import { ENGLISH, providerParts, type Words } from "@caretook/data/i18n";
import { fromGroupSections } from "./fromGroups";
import { compareProviders, fold, matchesQuery, queryTokens } from "./providerDirectory";
import { providerDescription } from "./providerText";

// The `@` popup's choices in a live document, pure: what's offered for the
// text typed after the `@`. The same matching and order as the With
// picker's (`providerDirectory`), but linked providers stay in, since a
// mention is also text. Editors given the group's members list matching
// members after the providers. Writers also get a last row that adds the typed
// name as a provider. No React or database; web:unit tests it.

export type MentionProvider = {
  id: string;
  type: ProviderType;
  name: string;
  specialty: string | null;
  practiceId: string | null;
  status: ProviderStatus;
  isPrimary: boolean;
  deletedAt: string | null;
};

export type MentionOption = { id: string; label: string; description: string };

/** How many choices the popup lists at most. */
export const MENTION_LIMIT = 20;

/**
 * The popup's choices for `query`: the group's providers that aren't
 * deleted, matching every typed word in the name, specialty or practice
 * name (case and accents ignored), in display order (primary, current, then
 * past), up to `limit`. Each says what it is: "Cardiology", "Pharmacy · Past".
 */
export const mentionOptions = (
  providers: readonly MentionProvider[],
  query: string,
  limit = MENTION_LIMIT,
  words: Words = ENGLISH,
): MentionOption[] => {
  const names = new Map(providers.map((p) => [p.id, p.name]));
  const tokens = queryTokens(query);
  return providers
    .filter((p) => !p.deletedAt)
    .filter((p) => matchesQuery(p, tokens, p.practiceId ? names.get(p.practiceId) : null))
    .sort(compareProviders)
    .slice(0, limit)
    .map((p) => ({
      id: p.id,
      label: p.name,
      description: providerDescription(p, p.practiceId ? names.get(p.practiceId) : null, words),
    }));
};

/** One of the group's current members, as the `@` popup reads them (a nameless one is never offered). */
export type MentionMember = { userId: string; name: string | null };

/**
 * The popup's member choices for `query`: the group's current members
 * (`members`) whose name matches every typed word (case and accents
 * ignored), by name, up to `limit`. Each one's `id` is their user id.
 */
export const memberMentionOptions = (
  members: readonly MentionMember[],
  query: string,
  limit = MENTION_LIMIT,
): MentionOption[] => {
  const tokens = queryTokens(query);
  return members
    .flatMap((m) => (m.name?.trim() ? [{ id: m.userId, label: m.name.trim() }] : []))
    .filter((m) => tokens.every((token) => fold(m.label).includes(token)))
    .sort((a, b) => a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((m) => ({ ...m, description: "" }));
};

/** The popup's last row for writers: add the typed name as a new provider (a clinician). */
export type MentionAdd = { kind: "add"; name: string; label: string };

/**
 * A row of a "From <group>" section: another group's provider (`id` is the
 * source's), copied here when picked. Rows of one group come together, each
 * carrying its section's `heading`.
 */
export type MentionFromGroup = {
  kind: "fromGroup";
  id: string;
  groupId: string;
  heading: string;
  label: string;
  description: string;
};

/** A row of the popup: one of the group's providers or members, another group's provider, or the add row. */
export type MentionChoice =
  | ({ kind: "provider" } & MentionOption)
  | ({ kind: "member" } & MentionOption)
  | MentionFromGroup
  | MentionAdd;

/** What the add row says. */
export const addProviderLabel = (name: string, words: Words = ENGLISH) =>
  words.of(providerParts)("mention.add", { name });

/** A name, compared: case, accents and spacing ignored. */
const sameName = (name: string) => queryTokens(name).join(" ");

/**
 * The add row for `query`, or null: there's text, and no live provider in
 * the group has exactly that name (case, accents and spacing ignored), so
 * "Dr. Chen" is offered beside "Dr. Chen-Li" but not beside "dr. chen".
 */
export const mentionAddRow = (
  providers: readonly MentionProvider[],
  query: string,
  words: Words = ENGLISH,
): MentionAdd | null => {
  const name = query.trim().replace(/\s+/g, " ");
  const folded = sameName(name);
  if (!folded) return null;
  if (providers.some((p) => !p.deletedAt && sameName(p.name) === folded)) return null;
  return { kind: "add", name, label: addProviderLabel(name, words) };
};

/**
 * Every row of the popup, in order: the matching providers
 * (`mentionOptions`), then, when `members` is given, the matching members
 * (`memberMentionOptions`), then the "From <group>" sections of the user's other
 * groups (`others`; once something is typed, minus ones already here, up to
 * 5 each: `fromGroupSections`), then, for writers (`canAdd`), the add row.
 * The add row is always the separate, final part.
 */
export const mentionChoices = (
  providers: readonly MentionProvider[],
  query: string,
  {
    canAdd,
    limit = MENTION_LIMIT,
    others = [],
    members,
  }: {
    canAdd: boolean;
    limit?: number;
    others?: readonly OtherGroupProviders[];
    members?: readonly MentionMember[];
  },
  words: Words = ENGLISH,
): MentionChoice[] => {
  const matches: MentionChoice[] = mentionOptions(providers, query, limit, words).map((o) => ({
    kind: "provider",
    ...o,
  }));
  const people: MentionChoice[] = members
    ? memberMentionOptions(members, query, limit).map((o) => ({ kind: "member", ...o }))
    : [];
  const fromGroups: MentionChoice[] = fromGroupSections(others, providers, query, undefined, words).flatMap(
    (s) =>
      s.options.map((o) => ({
        kind: "fromGroup" as const,
        id: o.sourceId,
        groupId: o.groupId,
        heading: s.heading,
        label: o.label,
        description: o.description,
      })),
  );
  const add = canAdd ? mentionAddRow(providers, query, words) : null;
  return [...matches, ...people, ...fromGroups, ...(add ? [add] : [])];
};

/**
 * Whether the popup stays open for `query` (what's typed after the `@`,
 * spaces allowed so a new name like "Rosa Lind" can be typed whole). It
 * closes on a leading space, and once a third word starts while the words
 * before it match no provider here or in the other groups' sections
 * (`others`), nor a member (`members`): "@Mom said to" is text, not a search, while "@Dr. Elena Al"
 * still finds Dr. Elena Alvarez.
 */
export const mentionQueryOpen = (
  providers: readonly MentionProvider[],
  query: string,
  others: readonly OtherGroupProviders[] = [],
  members: readonly MentionMember[] = [],
) => {
  if (/^\s/.test(query)) return false;
  const lastSpace = query.search(/\s\S*$/);
  if (lastSpace < 0) return true;
  const before = query.slice(0, lastSpace);
  return (
    queryTokens(before).length < 2 ||
    mentionOptions(providers, before, 1).length > 0 ||
    fromGroupSections(others, providers, before, 1).length > 0 ||
    memberMentionOptions(members, before, 1).length > 0
  );
};
