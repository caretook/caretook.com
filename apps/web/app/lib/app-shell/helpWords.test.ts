import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ENGLISH } from "@caretook/data/i18n/server";
import { expect, it } from "vitest";

// The help pages that quote the app, each with the words it quotes (`namespace:key`).
// The site (apps/docs) builds alone, so this is what notices a renamed word.

const ROLES = ["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"].map(
  (role) => `labels:role.${role}`,
);
const keys = (ns: string, ...names: string[]) => names.map((name) => `${ns}:${name}`);

const QUOTED: Record<string, readonly string[]> = {
  "start/words.mdx": [
    ...ROLES,
    ...keys(
      "labels",
      "medicationStatus.completed",
      "medicationStatus.discontinued",
      "codeStatus.fullCode",
      "codeStatus.dnr",
      "codeStatus.dnrPolst",
      "doseStatus.given",
      "doseStatus.skipped",
      "doseStatus.refused",
    ),
    ...keys("medicationText", "dose.missed"),
    ...keys("entryMembers", "roles.driver", "roles.going", "claim.button", "sections.needsSomeone"),
    ...keys(
      "medications",
      "form.strength",
      "form.dose",
      "pass.givenAll",
      "schedule.scheduled",
      "schedule.interval",
      "schedule.asNeeded",
      "back.schedule",
    ),
    ...keys(
      "frame",
      "sections.medications",
      "sections.timeline",
      "sections.planner",
      "account.settings",
      "sync.offline",
      "group.settings",
    ),
    ...keys("medicationPrint", "controls.sheets.emergency"),
    ...keys("timelineToday", "card.heading"),
    ...keys("settings", "pages.not-saved.label"),
    ...keys("common", "kit.undo"),
    ...keys("groupSettings", "pages.recent.label"),
  ],
  "start/setup.mdx": [
    ...keys("joining", "join.code.heading", "form.name", "form.email", "form.password", "verify.sendNew"),
    ...keys("groupPages", "new.recipient", "new.preferred", "new.name", "new.create"),
    ...keys("setup", "frame.later"),
    ...keys("providerParts", "form.add"),
    ...keys("carePeriods", "form.saveNew"),
    ...keys("profile", "conditions.none"),
    ...keys("labels", "periodType.home", "role.owner"),
    ...keys("frame", "group.finishSetup", "nudge.never"),
  ],
  "start/invite.mdx": [
    ...ROLES,
    ...keys("frame", "group.settings"),
    ...keys(
      "members",
      "title",
      "invite.button",
      "invite.email",
      "roleField",
      "invite.language",
      "invite.submit",
      "pending.title",
      "pending.resend",
      "pending.revoke",
      "link.button",
      "link.copy",
      "link.share",
      "requests.title",
      "list.remove",
      "roleHelp.link",
    ),
  ],
  "start/invited.mdx": [
    ...ROLES,
    ...keys(
      "joining",
      "form.name",
      "form.password",
      "invite.join",
      "invite.ask",
      "invite.decline",
      "invite.closed.expired.title",
      "invite.wrongAccountHeading",
    ),
    ...keys("frame", "group.settings", "sections.medications", "sections.planner", "sections.timeline"),
    ...keys("members", "title"),
    ...keys("entryMembers", "claim.button", "sections.needsSomeone"),
  ],
  "how/whos-who.mdx": [
    ...ROLES,
    ...keys("groupPages", "new.preferred"),
    ...keys("frame", "group.settings"),
    ...keys("members", "title", "roleHelp.link"),
    ...keys("settings", "pages.contact.label"),
    ...keys("entryMembers", "roles.driver"),
  ],
  "everyday/giving-medications.mdx": [
    ...keys("labels", "doseStatus.given", "doseStatus.skipped", "doseStatus.refused", "entryKind.dose"),
    ...keys(
      "medications",
      "dose.skipped",
      "dose.refused",
      "dose.double",
      "mark.note",
      "mark.confirm.skipped",
      "mark.confirm.refused",
    ),
    ...keys("medicationText", "dose.due", "dose.overdue", "dose.missed"),
    ...keys("medicationPages", "tabs.schedule"),
    ...keys("timelineForms", "fields.when", "actions.logAnyway"),
    ...keys("frame", "sections.timeline"),
    ...keys("common", "kit.undo"),
    ...keys("entries", "menu.delete"),
  ],
  "everyday/med-times.mdx": [
    ...keys(
      "medications",
      "pass.givenAll",
      "dose.refused",
      "schedule.scheduled",
      "schedule.interval",
      "schedule.asNeeded",
    ),
    ...keys(
      "medicationPages",
      "tabs.passes",
      "tabs.schedule",
      "add",
      "menu.pass",
      "passes.name",
      "passes.time",
      "passes.add",
    ),
    ...keys("frame", "sections.medications", "sections.timeline"),
    ...keys("common", "actions.edit", "actions.delete", "kit.undo"),
    ...keys("entries", "menu.delete"),
  ],
  "how/care-periods.mdx": [
    ...keys(
      "labels",
      "periodType.home",
      "periodType.emergency",
      "periodType.hospital",
      "periodType.rehab",
      "periodType.assistedLiving",
      "periodType.memoryCare",
      "periodType.nursingHome",
      "periodType.hospiceHome",
      "periodType.hospiceFacility",
      "periodType.other",
    ),
    ...keys("frame", "sections.timeline", "sections.providers", "group.periods"),
    ...keys("timeline", "day.changePeriod"),
    ...keys(
      "carePeriods",
      "list.add",
      "form.type",
      "form.label",
      "form.room",
      "form.started",
      "place.title",
      "suggest.hospital",
    ),
    ...keys("search", "title", "period.label"),
    ...keys("visitText", "section.stays"),
    ...keys("common", "kit.undo"),
  ],
  "how/timeline-and-planner.mdx": [
    ...keys("frame", "sections.timeline", "sections.planner", "sections.medications"),
    ...keys(
      "labels",
      "entryKind.note",
      "entryKind.symptom",
      "entryKind.vital",
      "entryKind.dose",
      "entryKind.nutrition",
      "entryKind.labResults",
      "entryKind.event",
      "entryKind.medicationChange",
      "entryKind.conditionChange",
    ),
    ...keys("timelineToday", "card.heading"),
    ...keys(
      "planner",
      "tabs.upcoming",
      "tabs.past",
      "tabs.todos",
      "tabs.tags",
      "add.label",
      "add.event",
      "add.todo",
    ),
    ...keys("events", "cancelled"),
  ],
  "how/providers-medications-events.mdx": [
    ...keys(
      "labels",
      "providerType.clinician",
      "providerType.practice",
      "providerType.pharmacy",
      "providerType.lab",
      "providerType.other",
      "conditionField.diagnosedBy",
      "conditionField.managedBy",
    ),
    ...keys("medications", "providers.prescriber.title", "providers.pharmacy.title"),
    ...keys("planner", "row.call", "row.directions"),
    ...keys("frame", "sections.providers"),
    ...keys(
      "providers",
      "contact.title",
      "visits.title",
      "visits.prepare",
      "page.notes",
      "linked.title",
      "medications.title",
      "medications.prescribes",
      "medications.fills",
      "conditions.title",
      "conditions.diagnosed",
      "conditions.manages",
    ),
    ...keys("todos", "linked.title"),
    ...keys("providerShell", "past"),
    ...keys("shellText", "removedProvider"),
    ...keys("providerParts", "primary"),
    ...keys("common", "kit.undo"),
  ],
  "how/notes-todos-tags.mdx": [
    ...keys("timelineToday", "live.join"),
    ...keys("todos", "link.label", "linked.title"),
    ...keys("frame", "sections.providers", "sections.medications", "sections.planner", "group.settings"),
    ...keys("planner", "tabs.tags"),
    ...keys("tags", "chips.add", "menu.manage"),
    ...keys("groupSettings", "pages.tags.label"),
    ...keys("common", "kit.undo"),
  ],
  "everyday/appointment.mdx": [
    ...keys("frame", "sections.planner", "sections.providers", "sections.medications"),
    ...keys("planner", "add.label", "add.event", "row.call", "row.directions", "tabs.todos"),
    ...keys("entryMembers", "roles.driver"),
    ...keys("entries", "menu.remind", "menu.prepare", "menu.print", "menu.reschedule", "menu.cancel"),
    ...keys("providers", "visits.prepare"),
    ...keys("visitPrepSheet", "startFrom", "insert"),
    ...keys("visitText", "heading"),
    ...keys("labels", "entryKind.medicationChange"),
    ...keys("events", "cancelled", "reschedule.keepOld"),
  ],
  "everyday/event-roles.mdx": [
    ...keys(
      "entryMembers",
      "roles.driver",
      "roles.going",
      "roles.phoneSupport",
      "claim.button",
      "claim.every.stop",
      "sheet.needs.title",
      "sheet.needs.fill",
      "sheet.newRole.button",
      "sheet.newRole.keep",
      "sections.needsSomeone",
      "need.scope.only",
      "need.scope.every",
    ),
    ...keys("entries", "menu.manageCaretakers"),
    ...keys("planner", "tabs.upcoming"),
    ...keys("labels", "filterName.assignee", "todoWho.unassigned"),
    ...keys("timelineToday", "card.heading"),
    ...keys("frame", "group.settings"),
    ...keys("groupSettings", "pages.roles.label"),
    ...keys("common", "kit.undo"),
  ],
  "everyday/todos.mdx": [
    ...keys("frame", "sections.planner"),
    ...keys("planner", "add.label", "add.todo", "tabs.todos"),
    ...keys("todoPages", "form.due", "assignee.legend", "repeat.legend", "page.notes.title", "list.done"),
    ...keys(
      "todos",
      "link.label",
      "linked.title",
      "menu.addSubtask",
      "menu.delete",
      "menu.reopen",
      "section.overdue",
      "section.today",
      "section.undated",
      "repeatDelete.skip",
      "repeatDelete.stop",
    ),
    ...keys("entryMembers", "claim.button"),
    ...keys("labels", "filterName.assignee", "todoWho.unassigned", "todoWho.mine", "doseStatus.given"),
    ...keys("common", "kit.undo"),
  ],
  "staying-in-step/offline.mdx": [
    ...keys(
      "frame",
      "sync.banner",
      "sync.offline",
      "sync.offlineWaiting_other",
      "sync.syncing",
      "sync.failed",
      "sync.notSaved_other",
      "account.settings",
      "group.settings",
      "signOut.stay",
    ),
    ...keys("profile", "needsConnection"),
    ...keys("auth", "messages.offlineTooLong"),
  ],
  "trouble/messages.mdx": [
    ...keys(
      "frame",
      "sync.failed",
      "sync.failedToast",
      "sync.failedHint",
      "sync.stalledHint",
      "sync.notSaved_one",
      "update.ready",
      "update.reload",
      "stuck.message",
      "error.notFoundTitle",
      "error.notFound",
      "error.back",
      "account.settings",
      "account.report",
      "group.settings",
    ),
    ...keys("settings", "pages.not-saved.label", "notSaved.tryAgain", "notSaved.dismiss"),
    ...keys("shellPages", "unsaved.reason.failed", "unsaved.reason.notFound", "unsaved.reason.unauthorized"),
    ...keys("profile", "needsConnection"),
    ...keys("auth", "messages.offlineTooLong", "messages.offline"),
    ...keys("problemReport", "question", "send"),
  ],
  "paper/emergency-sheet.mdx": [
    ...keys("frame", "group.profile"),
    ...keys("medicationPrint", "controls.print", "controls.sheets.emergency"),
    ...keys("booklet", "setup.print"),
    ...keys(
      "emergencySheet",
      "header.title",
      "sections.basics",
      "sections.note",
      "sections.contact",
      "sections.insurance",
      "sections.emergency",
      "sections.medications",
      "sections.allergies",
      "sections.conditions",
      "sections.careTeam",
      "emergency.primary",
    ),
    ...keys("providerParts", "primary"),
    ...keys("medications", "allergies.none", "allergies.notRecorded"),
    ...keys("profile", "basics.codeStatus", "conditions.none"),
    ...keys("profilePages", "emergency.addOutside"),
  ],
  "easy/easy-mode.mdx": [
    ...keys("timelineToday", "now.heading", "todos.heading", "removeLast", "toggle.easy", "toggle.full"),
    ...keys("jot", "tiles.feel.he", "tiles.medicines.he", "tiles.note.he"),
    ...keys("settings", "pages.timeline.label", "timeline.easyMode", "timeline.easyAlways"),
    ...keys("labels", "role.easy_helper", "role.easy_viewer", "roleGroup.easier"),
    ...keys("frame", "sections.medications", "sections.providers", "account.settings", "group.settings"),
    ...keys("members", "title"),
    ...keys(
      "groupSettings",
      "pages.details.label",
      "details.easy.title",
      "details.easy.mode.learned",
      "details.easy.mode.fixed",
      "details.easy.mode.custom",
    ),
    ...keys("common", "kit.undo"),
  ],
  "account/who-sees-what.mdx": [
    ...ROLES,
    ...keys("frame", "group.settings", "account.settings"),
    ...keys("members", "title", "roleHelp.link"),
    ...keys("settings", "pages.contact.label"),
    ...keys(
      "groupSettings",
      "pages.details.label",
      "details.outside.label",
      "pages.calendar.label",
      "details.files.title",
    ),
    ...keys("connections", "calendar.details.toggle"),
    ...keys(
      "profilePages",
      "documents.audience.label",
      "documents.audience.everyone",
      "documents.audience.writers",
      "documents.audience.admins",
    ),
  ],
  "account/leaving.mdx": [
    ...keys("frame", "group.settings"),
    ...keys("members", "title", "list.leave", "list.remove"),
    ...keys("labels", "role.owner", "role.viewer"),
    ...keys("entryMembers", "person.former"),
    ...keys("accountSettings", "export.group.title"),
    ...keys("groupSettings", "pages.details.label", "details.delete.title"),
  ],
  "account/your-data.mdx": [
    ...keys("frame", "account.settings", "group.settings"),
    ...keys("settings", "pages.account.label"),
    ...keys(
      "accountSettings",
      "export.title",
      "export.download",
      "export.group.title",
      "delete.title",
      "delete.button",
    ),
    ...keys("groupSettings", "pages.details.label"),
    ...keys("entryMembers", "person.former"),
  ],
  "account/sign-in.mdx": [
    ...keys(
      "auth",
      "signIn.password",
      "signIn.email",
      "signIn.sendEmail",
      "signIn.code",
      "signIn.resend",
      "signIn.forgot",
      "twoFactor.useBackup",
      "messages.offlineTooLong",
    ),
    ...keys("joining", "reset.heading", "reset.send", "reset.save", "verify.heading", "verify.sendNew"),
    ...keys("frame", "account.settings"),
    ...keys("settings", "pages.account.label", "pages.devices.label", "devices.signOutOthers"),
    ...keys("accountSettings", "twoFactor.title", "twoFactor.turnOn", "twoFactor.newCodes"),
  ],
  "paper/booklet.mdx": [
    ...keys("frame", "group.booklet"),
    ...keys(
      "booklet",
      "setup.pagesToPrint",
      "setup.unselectAll",
      "setup.print",
      "pages.cover.title",
      "pages.providers.title",
      "pages.contacts.title",
      "pages.weekly.title",
      "pages.medicationChanges.title",
      "cover.photosTitle",
    ),
    ...keys("profilePages", "title"),
    ...keys("profile", "routine.title", "print.title"),
    ...keys("medicationPrint", "list.title"),
    ...keys(
      "bookletLogs",
      "schedule.title",
      "asNeeded.title",
      "timeline.title",
      "todos.title",
      "visitNotes.title",
    ),
    ...keys("connections", "assistants.readOnly.label"),
  ],
  "everyday/as-needed.mdx": [
    ...keys("medications", "schedule.asNeeded", "schedule.most", "schedule.least"),
    ...keys("frame", "sections.medications"),
    ...keys("medicationPages", "tabs.schedule", "log.button", "log.anyway"),
    ...keys("common", "kit.undo"),
    ...keys("bookletLogs", "asNeeded.title"),
    ...keys("medicationText", "dose.nextFrom"),
  ],
  "staying-in-step/reminders.mdx": [
    ...keys("frame", "group.settings"),
    ...keys(
      "connections",
      "calendar.title",
      "calendar.reminders.title",
      "calendar.reminders.on",
      "calendar.reminders.when",
      "calendar.details.toggle",
      "calendar.feed.title",
      "calendar.feed.create",
      "calendar.feed.copy",
      "calendar.feed.addApple",
      "calendar.feed.addGoogle",
      "calendar.feed.addOutlook",
      "calendar.feed.regenerate",
      "calendar.feed.revoke",
    ),
    ...keys("emails", "reminder.turnOff"),
    ...keys("entries", "menu.remind", "remind.default", "remind.mute", "remind.extra", "remind.save"),
  ],
  "staying-in-step/same-thing.mdx": [
    ...keys("timelineToday", "live.join"),
    ...keys("labels", "doseStatus.given"),
    ...keys("frame", "account.settings"),
    ...keys("settings", "pages.not-saved.label"),
  ],
  "trouble/undo.mdx": [
    ...keys("common", "kit.undo"),
    ...keys("frame", "group.settings"),
    ...keys("groupSettings", "pages.recent.label"),
  ],
};

const english = (quoted: string): unknown => {
  const [ns, key = ""] = quoted.split(":");
  return key
    .split(".")
    .reduce<unknown>(
      (at, part) => (at as Record<string, unknown> | undefined)?.[part],
      ENGLISH.find((namespace) => namespace.ns === ns)?.text,
    );
};

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * Each bold run and each heading of a page, also without a leading "The", quote
 * marks around it and a closing `.` or `:`. The first letter's case doesn't count.
 */
const quotedWords = (source: string) => [
  ...new Set(
    [...source.matchAll(/\*\*(.+?)\*\*|^#{1,6} +([^\n]+)$/gms)].flatMap(([, bold, heading]) => {
      const run = (bold ?? heading ?? "").replace(/\s+/g, " ").trim();
      const unquoted = run.replace(/^["“](.*)["”]$/, "$1");
      const bare = unquoted.replace(/[.:]$/, "");
      return [run, unquoted, bare, bare.replace(/^The /, "")].map(lowerFirst);
    }),
  ),
];

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a whole quoted word is the app's text, with anything in its `{{placeholders}}`' place. */
const isQuoted = (text: string, words: readonly string[]) => {
  const parts = lowerFirst(text).split(/\{\{.*?\}\}/);
  const pattern = new RegExp(`^${parts.map(escapeRegExp).join(".+")}$`);
  return words.some((word) => pattern.test(word));
};

it.each(Object.entries(QUOTED))("%s quotes the app's words", (page, quoted) => {
  const path = fileURLToPath(new URL(`../../../../docs/src/content/docs/${page}`, import.meta.url));
  const words = quotedWords(readFileSync(path, "utf8"));
  const stale = quoted.flatMap((key) => {
    const word = english(key);
    if (typeof word === "string" && isQuoted(word, words)) return [];
    return [
      `${page} does not show ${key} (${JSON.stringify(word)}) in bold or as a heading: update the page`,
    ];
  });
  expect(stale).toEqual([]);
});
