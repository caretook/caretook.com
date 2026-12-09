// The connect guide's wording (B-193): the address a member
// gives their own AI assistant, the short steps for Claude and for ChatGPT,
// each vendor's help page, and the notes for a switch that's off and for a
// viewer. Pure and client-safe. All vendor wording lives here, so the
// runbook's connector check (by hand, before launch) has one place to fix
// when a menu moves.

import type { Words } from "@caretook/data/i18n";

import { connections, ENGLISH } from "@caretook/data/i18n";
import { isEasyRole, isWriterRole } from "@caretook/data/permissions";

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

/** The two assistants the guide covers, in the order it shows them, in the language of `words` (English without). */
export const connectClients = (words: Words = ENGLISH): readonly ConnectClient[] => {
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
        t("guide.chatgpt.steps.open"),
        t("guide.chatgpt.steps.create"),
        t("guide.chatgpt.steps.signIn"),
        t("guide.chatgpt.steps.ask"),
      ],
      help: {
        label: t("guide.chatgpt.help"),
        href: "https://help.openai.com/en/articles/11487775-connectors-in-chatgpt",
      },
    },
  ];
};

export const CONNECT_CLIENTS: readonly ConnectClient[] = connectClients();

export const GUIDE_INTRO = connections.text.guide.intro;

/** Where the guide is: one group's Assistants page, or Settings → Devices (every group). */
export type GuidePlace = "group" | "account";

/** One of the member's groups, as far as the guide cares: their role and the group's switch. */
export type GuideGroup = { role: string | null; enabled: boolean };

export type GuideView =
  /** Every one of the member's groups gives them an easy role: no guide at all (they can't connect). */
  | { show: "none" }
  /** No group allows assistants: the off note instead of the address and steps. */
  | { show: "off"; note: string }
  /** The address and steps, with the viewer note when it applies. */
  | { show: "steps"; viewerNote: string | null };

/** The notes in English: the screen says them in the language in use (`connections.guide.off`, `.viewer`). */
export const OFF_NOTE = connections.text.guide.off;

export const VIEWER_NOTE = connections.text.guide.viewer;

/**
 * What the guide shows. On a group's page, `groups` is that one group and
 * `canToggle` says whether the member is an owner (they get the switch
 * above). On Devices, `groups` is every group the member is in.
 */
export const guideView = (
  place: GuidePlace,
  groups: readonly GuideGroup[],
  canToggle = false,
  words: Words = ENGLISH,
): GuideView => {
  const t = words.of(connections);
  // The easy roles never connect an assistant: their groups don't count.
  const connectable = groups.filter((g) => !isEasyRole(g.role));
  if (groups.length && !connectable.length) return { show: "none" };
  const on = connectable.filter((g) => g.enabled && g.role);
  if (on.length === 0)
    return {
      show: "off",
      note: t(place === "account" ? "guide.off.account" : canToggle ? "guide.off.owner" : "guide.off.member"),
    };
  const viewers = on.filter((g) => !isWriterRole(g.role)).length;
  const viewerNote =
    viewers === 0
      ? null
      : place === "group"
        ? t("guide.viewer.group")
        : viewers === on.length
          ? t("guide.viewer.account")
          : t("guide.viewer.some");
  return { show: "steps", viewerNote };
};

export const COPIED = connections.text.guide.copied;
export const COPY_FAILED = connections.text.guide.copyFailed;

// Asking the owners to turn assistants on (B-194): beside the
// off note, for members who aren't owners. A member may ask once a week per
// group (ASSISTANT_REQUEST_WINDOW_DAYS); until then the button reads "Asked on
// <date>".

export const ASK_OWNERS = connections.text.guide.ask.button;
export const ASKING_OWNERS = connections.text.guide.ask.asking;
export const ASKED_NOTE = connections.text.guide.ask.note;
export const ASK_OFFLINE = connections.text.guide.ask.offline;
export const ASK_FAILED = connections.text.guide.ask.failed;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a member who last asked at `askedAt` (ISO, or null) may ask again at `now`. */
export const canAskAgain = (askedAt: string | null, now: Date, windowDays: number) =>
  !askedAt || now.getTime() - new Date(askedAt).getTime() >= windowDays * DAY_MS;

/** "Asked on November 21": the day of the last request, in the device's zone. */
export const askedOn = (askedAt: string, locale?: string, timeZone?: string, words: Words = ENGLISH) =>
  words.of(connections)("guide.ask.asked", {
    date: new Date(askedAt).toLocaleDateString(locale ?? words.locale, {
      month: "long",
      day: "numeric",
      timeZone,
    }),
  });
