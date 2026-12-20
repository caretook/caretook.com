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
    ...keys("members", "title", "roleHelp.link", "sharing.legend"),
    ...keys("entryMembers", "roles.driver"),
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

/** Whether a whole quoted word is the app's text, with anything in its `{{placeholders}}`' place. */
const isQuoted = (text: string, words: readonly string[]) => {
  const parts = lowerFirst(text).split(/\{\{.*?\}\}/);
  const pattern = new RegExp(`^${parts.map((part) => RegExp.escape(part)).join(".+")}$`);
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
