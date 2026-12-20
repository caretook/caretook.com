/** The help site (`apps/docs`): the live one from every deployment. */
export const HELP_SITE = "https://help.caretook.com";

/**
 * The help site's pages the app and its emails link to: the only place either
 * gets a help address from. An email already sent keeps its address, so one
 * here never changes without a redirect.
 */
export const HELP_PAGES = {
  home: "/",
  jot: "/jot/start/",
  setup: "/start/setup/",
  invite: "/start/invite/",
  invited: "/start/invited/",
  givingMedications: "/everyday/giving-medications/",
  medTimes: "/everyday/med-times/",
  messages: "/trouble/messages/",
  easyMode: "/easy/easy-mode/",
  carePeriods: "/how/care-periods/",
  appointment: "/everyday/appointment/",
  eventRoles: "/everyday/event-roles/",
  tags: "/how/notes-todos-tags/",
  booklet: "/paper/booklet/",
  asNeeded: "/everyday/as-needed/",
  undo: "/trouble/undo/",
  signIn: "/account/sign-in/",
} as const;
