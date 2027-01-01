import type { EasyModeSetting } from "./easyMode";
import type { Language } from "./language";
import type { UnitChoices } from "../timeline/vitals";

import { z } from "zod";
import { DEFAULT_EASY_MODE_SETTING, EASY_MODE_SETTINGS } from "./easyMode";
import { DEFAULT_LANGUAGE, LANGUAGES, parseLanguage } from "./language";
import { UNIT_OPTIONS } from "../timeline/vitals";

// Per-user settings, stored as jsonb on `user.preferences`. Every field is
// optional so new settings need no migration; read them through the
// resolvers below, which fill in defaults. Client-safe.

export const DEFAULT_UNITS: UnitChoices = {
  temperature: "f",
  weight: "lb",
  glucose: "mg/dL",
  volume: "mL",
  energy: "kcal",
};

export const unitChoicesZSchema = z.strictObject({
  temperature: z.enum(UNIT_OPTIONS.temperature),
  weight: z.enum(UNIT_OPTIONS.weight),
  glucose: z.enum(UNIT_OPTIONS.glucose),
  volume: z.enum(UNIT_OPTIONS.volume),
  energy: z.enum(UNIT_OPTIONS.energy),
});

/** How the timeline lists entries: dense rows, or one card per entry. */
export const TIMELINE_VIEWS = ["rows", "cards"] as const;
export type TimelineView = (typeof TIMELINE_VIEWS)[number];
export const DEFAULT_TIMELINE_VIEW: TimelineView = "rows";

/** How the providers list shows each provider: a dense row, or the fuller item. Its own setting, same choices. */
export type ProvidersView = TimelineView;
export const DEFAULT_PROVIDERS_VIEW: ProvidersView = "rows";

/** How the Planner's Tags tab shows each record: a dense row, or the fuller item. Its own setting, same choices. */
export type TagsView = TimelineView;
export const DEFAULT_TAGS_VIEW: TagsView = "rows";

/**
 * The line under each timeline day: off, or on (`highlights`: what stands
 * out that day). Off unless chosen.
 */
export const DAY_SUMMARY_MODES = ["off", "highlights"] as const;
export type DaySummaryMode = (typeof DAY_SUMMARY_MODES)[number];
export const DEFAULT_DAY_SUMMARY_MODE: DaySummaryMode = "off";
/** What a stored day summaries setting may hold: the modes, and `full` (everything), which was once a third and reads as on. */
const STORED_DAY_SUMMARY_MODES = [...DAY_SUMMARY_MODES, "full"] as const;

/**
 * The timeline rows' author avatars, as the viewer chose in the view menu:
 * shown or hidden. Unset follows the filter (`showAuthorAvatars`).
 */
export const AUTHOR_AVATAR_CHOICES = ["show", "hide"] as const;
export type AuthorAvatars = (typeof AUTHOR_AVATAR_CHOICES)[number];

/** The most care groups whose setup card one account remembers dismissing. */
export const MAX_SETUP_DISMISSED = 500;

/**
 * The setup nudges someone can retire (Don't ask again); new ones go at the
 * end. `contact` is an invited member's, `entry` anyone's, the rest the
 * group's creator's.
 */
export const SETUP_NUDGES = ["help", "entry", "invite", "connect", "contact"] as const;
export type SetupNudge = (typeof SETUP_NUDGES)[number];

/** The most care groups whose setup one account remembers. */
export const MAX_GROUP_SETUP = 500;

/**
 * One group's setup, as the account that set it up left it: the setup pages
 * opened (anywhere, and in the installed app), and the nudges retired.
 */
const groupSetupEntryZSchema = z.strictObject({
  opened: z.literal(true).optional(),
  openedInApp: z.literal(true).optional(),
  retired: z.array(z.enum(SETUP_NUDGES)).max(SETUP_NUDGES.length).optional(),
});
export type GroupSetupEntry = z.infer<typeof groupSetupEntryZSchema>;
/** Per care group id. */
export type GroupSetup = Record<string, GroupSetupEntry>;

const groupSetupZSchema = z
  .record(z.uuid(), groupSetupEntryZSchema)
  .refine((setup) => Object.keys(setup).length <= MAX_GROUP_SETUP, {
    message: `At most ${MAX_GROUP_SETUP} groups`,
  });

export const languageZSchema = z.enum(LANGUAGES);

export const userPreferencesZSchema = z.strictObject({
  units: unitChoicesZSchema.partial().optional(),
  timelineView: z.enum(TIMELINE_VIEWS).optional(),
  providersView: z.enum(TIMELINE_VIEWS).optional(),
  tagsView: z.enum(TIMELINE_VIEWS).optional(),
  /** Easy mode: your own choice, easy or full (easyMode.ts). */
  easyMode: z.enum(EASY_MODE_SETTINGS).optional(),
  daySummary: z.enum(STORED_DAY_SUMMARY_MODES).optional(),
  /** The timeline rows' author avatars, shown or hidden; unset follows the filter (`showAuthorAvatars`). */
  authorAvatars: z.enum(AUTHOR_AVATAR_CHOICES).optional(),
  /** The language they chose (language.ts); unset follows the browser. */
  language: languageZSchema.optional(),
  /** "Never show me again" on the install tip; unset shows it. Nothing unsets it. */
  installTip: z.literal("never").optional(),
  /** The care groups whose setup card you dismissed. Only ever grows (`mergeSetupDismissed`). */
  setupDismissed: z.array(z.uuid()).max(MAX_SETUP_DISMISSED).optional(),
  /** Each care group's setup record (opened, retired nudges). Only ever grows (`mergeGroupSetup`). */
  groupSetup: groupSetupZSchema.optional(),
  /** "Keep sections open" on the filter sheet: every section unfolded when it opens; unset is off. */
  filterSectionsOpen: z.boolean().optional(),
});
export type UserPreferences = z.infer<typeof userPreferencesZSchema>;

/** The user's display units, with defaults for anything unset. */
export const resolveUnits = (prefs: UserPreferences | null | undefined): UnitChoices => ({
  ...DEFAULT_UNITS,
  ...prefs?.units,
});

export const resolveTimelineView = (prefs: UserPreferences | null | undefined): TimelineView =>
  prefs?.timelineView ?? DEFAULT_TIMELINE_VIEW;

export const resolveProvidersView = (prefs: UserPreferences | null | undefined): ProvidersView =>
  prefs?.providersView ?? DEFAULT_PROVIDERS_VIEW;

export const resolveTagsView = (prefs: UserPreferences | null | undefined): TagsView =>
  prefs?.tagsView ?? DEFAULT_TAGS_VIEW;

/** Anything but a known setting (a stored `group` from before the easy roles) reads as the default. */
export const resolveEasyModeSetting = (prefs: UserPreferences | null | undefined): EasyModeSetting => {
  const stored: unknown = prefs?.easyMode;
  return EASY_MODE_SETTINGS.find((s) => s === stored) ?? DEFAULT_EASY_MODE_SETTING;
};

/** Unset is the default (off); any stored setting but `off` (`highlights`, or the old `full`) reads as on. */
export const resolveDaySummaryMode = (prefs: UserPreferences | null | undefined): DaySummaryMode => {
  const stored = prefs?.daySummary;
  if (stored === undefined) return DEFAULT_DAY_SUMMARY_MODE;
  return stored === "off" ? "off" : "highlights";
};

/** The language they chose, or undefined: the browser decides then (`resolveLanguage`). */
export const resolveLanguagePreference = (prefs: UserPreferences | null | undefined): Language | undefined =>
  parseLanguage(prefs?.language) ?? undefined;

/** The language they chose, else the default: the one rule for anything with no browser to ask (mail, reminders, feeds). */
export const savedOrDefault = (prefs: UserPreferences | null | undefined): Language =>
  resolveLanguagePreference(prefs) ?? DEFAULT_LANGUAGE;

/** Whether they said never to show the install tip; anything else reads as unset. */
export const resolveInstallTip = (prefs: UserPreferences | null | undefined): "never" | undefined => {
  const stored: unknown = prefs?.installTip;
  return stored === "never" ? stored : undefined;
};

export const resolveSetupDismissed = (prefs: UserPreferences | null | undefined): string[] =>
  prefs?.setupDismissed ?? [];

/**
 * Two lists of dismissed groups as one, so a dismissal made offline on one
 * device never undoes another device's. Keeps the newest within the cap.
 */
export const mergeSetupDismissed = (
  base: readonly string[] | null | undefined,
  added: readonly string[] | null | undefined,
): string[] => [...new Set([...(base ?? []), ...(added ?? [])])].slice(-MAX_SETUP_DISMISSED);

export const resolveGroupSetup = (prefs: UserPreferences | null | undefined): GroupSetup =>
  prefs?.groupSetup ?? {};

/**
 * Two setup records as one, so a change made offline on one device never
 * undoes another device's: every group from both, `opened` and
 * `openedInApp` once either has it, and both lists of retired nudges. Nothing is ever unset. Keeps the
 * newest groups within the cap (a group keeps its first place).
 */
export const mergeGroupSetup = (
  base: Readonly<GroupSetup> | null | undefined,
  added: Readonly<GroupSetup> | null | undefined,
): GroupSetup => {
  const merged: GroupSetup = {};
  for (const setup of [base ?? {}, added ?? {}])
    for (const [groupId, entry] of Object.entries(setup)) {
      const before = merged[groupId] ?? {};
      const retired = [...new Set([...(before.retired ?? []), ...(entry.retired ?? [])])];
      merged[groupId] = {
        ...((before.opened || entry.opened) && { opened: true as const }),
        ...((before.openedInApp || entry.openedInApp) && { openedInApp: true as const }),
        ...(retired.length > 0 && { retired }),
      };
    }
  return Object.fromEntries(Object.entries(merged).slice(-MAX_GROUP_SETUP));
};

/** Whether the filter sheet opens with every section unfolded; off unless they turned it on. */
export const resolveFilterSectionsOpen = (prefs: UserPreferences | null | undefined): boolean =>
  prefs?.filterSectionsOpen === true;

/** The author avatars choice, or undefined while they haven't chosen (anything unknown reads as unset). */
export const resolveAuthorAvatars = (
  prefs: UserPreferences | null | undefined,
): AuthorAvatars | undefined => {
  const stored: unknown = prefs?.authorAvatars;
  return AUTHOR_AVATAR_CHOICES.find((choice) => choice === stored);
};

/**
 * Whether the timeline's rows show their authors' avatars: as chosen, else
 * only while the timeline is filtered by two or more authors (`authors`: how
 * many the Logged by filter has on), when telling them apart matters.
 */
export const showAuthorAvatars = (choice: AuthorAvatars | undefined, authors: number): boolean =>
  choice ? choice === "show" : authors >= 2;
