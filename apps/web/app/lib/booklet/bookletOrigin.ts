import type { Words } from "@caretook/data/i18n";

import {
  carePeriods,
  frame,
  groupSettings,
  medicationPrint,
  medications,
  planner,
  profile,
  search,
  settings,
  setup,
} from "@caretook/data/i18n";
import { appUrls } from "../app-shell/appUrls";
import { isSettingsList } from "../app-shell/settingsNav";
import { groupHome } from "../core/urls";
import { bookletPageIn } from "./bookletLink";

// The page the booklet was opened from, for its Back link: named from its
// address, never from words in the history state.

/** Where the booklet's Back goes, and what it says. */
export type BookletOrigin = { url: string; label: string };

/** A page of the group's that opens the booklet on a phone (its path after the group's home), named; else null. */
const labelFor = (path: string, words: Words): string | null => {
  const [first, second, ...rest] = path.split("/").filter(Boolean);
  const sections = words.of(frame);
  // A list, or the add form over it; a record's own page isn't one.
  const list = !second || second === "new" || second === "import";
  switch (first) {
    case "timeline":
      return sections("sections.timeline");
    case "planner":
      return second === "tags" ? words.of(planner)("tabs.tags") : sections("sections.planner");
    case "todos":
      return list ? words.of(planner)("tabs.todos") : null;
    case "contacts":
      return list ? sections("sections.providers") : null;
    case "periods":
      return list ? words.of(carePeriods)("title") : null;
    case "medications":
      if (second === "print")
        return words.of(medicationPrint)(rest[0] === "week" ? "week.title" : "list.title");
      if (second === "schedule") return words.of(medications)("back.schedule");
      if (second === "passes") return words.of(medications)("back.passes");
      return !second || second === "list" ? words.of(medications)("back.list") : null;
    case "profile":
      return words.of(profile)(second === "print" ? "print.title" : "print.back");
    case "search":
      return words.of(search)("title");
    case "setup":
      return words.of(setup)("meta.setup");
    case "settings":
      return second ? null : words.of(groupSettings)("title");
    default:
      return null;
  }
};

/**
 * The page the booklet was opened from (`bookletPageState`), when it's one of
 * this group's that opens it, or the account's settings list (its header has
 * the group menu too); else null.
 */
export const bookletOriginFromState = (
  groupId: string,
  state: unknown,
  words: Words,
): BookletOrigin | null => {
  const from = bookletPageIn(state);
  if (!from?.startsWith("/") || from.startsWith("//")) return null;
  let url: URL;
  try {
    url = new URL(from, "http://caretook.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://caretook.invalid") return null;
  const home = `${groupHome(groupId)}/`;
  const label = isSettingsList(url.pathname, appUrls.settings())
    ? words.of(settings)("title")
    : url.pathname.startsWith(home)
      ? labelFor(url.pathname.slice(home.length), words)
      : null;
  return label ? { url: `${url.pathname}${url.search}`, label } : null;
};
