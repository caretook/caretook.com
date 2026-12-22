// The connect guide's wording (B-193): the address a member
// gives their own AI assistant, the short steps for Claude and for ChatGPT,
// each vendor's help page, and the notes for a switch that's off and for a
// viewer. Pure and client-safe. All vendor wording lives here, so the
// runbook's connector check (by hand, before launch) has one place to fix
// when a menu moves.

import type { Words } from "@caretook/data/i18n";

import { connectPage, connections } from "@caretook/data/i18n";
import { isEasyRole, isWriterRole } from "@caretook/data/permissions";
import { formatDate, localTimeZone } from "~/lib/core/format";
import { activeLanguage, textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";

/**
 * The MCP server's address: the API's origin (`VITE_API_ORIGIN`, the web
 * origin in the native app) or else this page's, plus `/mcp`.
 */
export const mcpUrl = (apiOrigin: string | undefined, pageOrigin: string) =>
  `${(apiOrigin || pageOrigin).replace(/\/+$/, "")}/mcp`;

export type ConnectClient = {
  id: "claude" | "chatgpt";
  name: string;
  steps: readonly string[];
  help: { label: string; href: string };
};

/** The two assistants the guide covers, in the order it shows them, in the language of `words`. */
export const connectClients = (words: Words = activeWords()): readonly ConnectClient[] => {
  const t = words.of(connections);
  return [
    {
      id: "claude",
      name: "Claude",
      steps: [
        t("guide.claude.steps.open"),
        t("guide.claude.steps.add"),
        t("guide.claude.steps.connect"),
        t("guide.claude.steps.ask"),
      ],
      help: {
        label: t("guide.claude.help"),
        href: "https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp",
      },
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      steps: [
        t("guide.chatgpt.steps.add"),
        t("guide.chatgpt.steps.create"),
        t("guide.chatgpt.steps.install"),
        t("guide.chatgpt.steps.ask"),
      ],
      help: {
        label: t("guide.chatgpt.help"),
        href: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
      },
    },
  ];
};

/** The group the guide is for: the member's role there and the group's switch. */
export type GuideGroup = { role: string | null; enabled: boolean };

export type GuideView =
  /** The group gives them an easy role: no guide at all (they can't connect). */
  | { show: "none" }
  /** The group doesn't allow assistants: the off note instead of the address and steps. */
  | { show: "off"; note: string }
  /** The address and steps, with the viewer note when it applies. */
  | { show: "steps"; viewerNote: string | null };

/** What the guide shows. `canToggle`: the member is an owner (they get the switch above). */
export const guideView = (
  { role, enabled }: GuideGroup,
  canToggle = false,
  words: Words = activeWords(),
): GuideView => {
  const t = words.of(connections);
  if (isEasyRole(role)) return { show: "none" };
  if (!enabled || !role) return { show: "off", note: t(canToggle ? "guide.off.owner" : "guide.off.member") };
  return { show: "steps", viewerNote: isWriterRole(role) ? null : t("guide.viewer") };
};

/**
 * The group whose Assistants page Settings → Devices points to: the one last
 * opened on this device (`remembered`), else the first of `groups`. Never one
 * where the member has an easy role, which can't connect.
 */
export const assistantsGroupFor = <G extends { id: string; role: string | null }>(
  groups: readonly G[],
  remembered: string | null,
): G | undefined => {
  const connectable = groups.filter((g) => g.role && !isEasyRole(g.role));
  return connectable.find((g) => g.id === remembered) ?? connectable[0];
};

// Asking the owners to turn assistants on (B-194): beside the
// off note, for members who aren't owners. A member may ask once a week per
// group (ASSISTANT_REQUEST_WINDOW_DAYS); until then the button reads "Asked on
// <date>". The words are `connectPage.ask`, which /connect's own text brings.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a member who last asked at `askedAt` (ISO, or null) may ask again at `now`. */
export const canAskAgain = (askedAt: string | null, now: Date, windowDays: number) =>
  !askedAt || now.getTime() - new Date(askedAt).getTime() >= windowDays * DAY_MS;

/** "Asked on November 21": the day of the last request, in the device's zone and the language in use. */
export const askedOn = (askedAt: string, timeZone = localTimeZone(), language = activeLanguage()) =>
  textOf(connectPage)("ask.asked", {
    date: formatDate(askedAt, "longMonthDay", timeZone, language),
    lng: language,
  });
