import { ORPCError } from "@orpc/server";
import {
  appSettingService,
  avatarChoiceZSchema,
  legalAcceptanceService,
  readAvatarChoice,
  resolveDaySummaryMode,
  resolveEasyModeSetting,
  resolveGroupSetup,
  resolveInstallTip,
  resolveLanguagePreference,
  resolveProvidersView,
  resolveSetupDismissed,
  resolveTagsView,
  resolveTimelineView,
  resolveUnits,
  userContactService,
  userPreferencesZSchema,
  userService,
} from "@caretook/data";
import { staffPasskeyOnly } from "@caretook/auth";
import { hasContactDetails, twoFactorRequirement } from "@caretook/data/domain";
import { z } from "zod";
import { unwrap } from "../errors";
import { authedProcedure } from "../procedures";
import { profileMe } from "../profiles/profiles";

export const me = {
  /** The signed-in user and their role in each care group. */
  get: authedProcedure.handler(async ({ context }) => {
    const user = unwrap(await userService.getWholeById(context, context.authUser.id));
    // The account was deleted after the session was issued.
    if (!user) throw new ORPCError("UNAUTHORIZED");
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
      /** Your avatar choice; an id this version doesn't know reads as unset. */
      avatar: readAvatarChoice({ color: user.avatarColor, icon: user.avatarIcon }),
      groupRoles: context.authUser.groupRoles ?? {},
      preferences: user.preferences,
      /** Display units with defaults filled in: what screens should use. */
      units: resolveUnits(user.preferences),
      timelineView: resolveTimelineView(user.preferences),
      providersView: resolveProvidersView(user.preferences),
      tagsView: resolveTagsView(user.preferences),
      easyMode: resolveEasyModeSetting(user.preferences),
      daySummary: resolveDaySummaryMode(user.preferences),
      /** The language you chose; left out until you choose one. */
      language: resolveLanguagePreference(user.preferences),
      /** "never" once you said not to show the install tip again; left out until then. */
      installTip: resolveInstallTip(user.preferences),
      setupDismissed: resolveSetupDismissed(user.preferences),
      /** Each care group's setup record, per group id; none is `{}`. */
      groupSetup: resolveGroupSetup(user.preferences),
      /** Whether your own contact details hold anything; never what they are, and not a preference. */
      hasContactDetails: hasContactDetails(unwrap(await userContactService.get(context))),
      /** Whether Caretook's terms must be agreed to before anything else (an account made through an app). */
      termsDue: unwrap(await legalAcceptanceService.owesTerms(user.id)),
    };
  }),

  /**
   * Agree to Caretook's terms when they're owed; for anyone else it does
   * nothing. `legal`: they ticked the box.
   */
  acceptTerms: authedProcedure.input(z.object({ legal: z.literal(true) })).handler(async ({ context }) => {
    unwrap(await legalAcceptanceService.acceptOwed(context.authUser.id));
    return { termsDue: false };
  }),

  /**
   * Change your own settings. Fields left out keep their current value;
   * `setupDismissed` and `groupSetup` are added to, never replaced.
   */
  updatePreferences: authedProcedure.input(userPreferencesZSchema).handler(async ({ context, input }) => {
    const preferences = unwrap(await userService.updateOwnPreferences(context, input));
    if (!preferences) throw new ORPCError("UNAUTHORIZED");
    return {
      preferences,
      units: resolveUnits(preferences),
      timelineView: resolveTimelineView(preferences),
      providersView: resolveProvidersView(preferences),
      tagsView: resolveTagsView(preferences),
      easyMode: resolveEasyModeSetting(preferences),
      daySummary: resolveDaySummaryMode(preferences),
      language: resolveLanguagePreference(preferences),
      installTip: resolveInstallTip(preferences),
    };
  }),

  /** Set or clear your own avatar: both ids are sent, and null is the default. */
  setAvatar: authedProcedure.input(avatarChoiceZSchema).handler(async ({ context, input }) => {
    const avatar = unwrap(await userService.updateOwnAvatar(context, input));
    if (!avatar) throw new ORPCError("UNAUTHORIZED");
    return { avatar };
  }),

  /** Change your own name: trimmed, 1 to 100 characters, as at sign-up. */
  setName: authedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .handler(async ({ context, input }) => {
      const name = unwrap(await userService.updateOwnName(context, input.name));
      if (name === null) throw new ORPCError("UNAUTHORIZED");
      return { name };
    }),

  /**
   * What two-factor sign-in asks of you (`none`, `grace` or `required`), and
   * the date staff set, as it's stored (null: not required). Never refused
   * for two-factor itself: it's how someone who must turn it on finds out.
   */
  twoFactor: authedProcedure.handler(async ({ context }) => {
    const requiredFrom = (await appSettingService.getSetting("security.twoFactorRequiredFrom")) ?? null;
    return { requirement: twoFactorRequirement(context.authUser, requiredFrom, new Date()), requiredFrom };
  }),

  /**
   * Whether you sign in with a passkey and nothing else once you have one
   * (Caretook staff, while the server's switch is on), for the words that say so.
   */
  signInRule: authedProcedure.handler(({ context }) => ({
    passkeyOnly: staffPasskeyOnly(context.authUser.roleNames),
  })),

  /** Your own contact details (profiles/profiles.ts). */
  ...profileMe,
};
