import type { AuthorAvatars } from "@caretook/data/schema";

import { showAuthorAvatars } from "@caretook/data/schema";
import { saveSettings } from "~/lib/app-shell/me";

/**
 * Whether the timeline's rows show their authors' avatars, and the view
 * menu's change to it, per user (`authorAvatars`). Unset, they show only
 * while the Logged by filter has two or more authors on (`authors`); a choice
 * wins either way. `current` comes from the settings store
 * (`useMySettings`), which a change publishes to at once, so the rows switch
 * straight away; offline, it's saved on the next online visit (`saveSettings`).
 */
export function useAuthorAvatars(userId: string, current: AuthorAvatars | undefined, authors: number) {
  const change = (next: AuthorAvatars) => {
    saveSettings(userId, { authorAvatars: next }).catch(() => undefined);
  };
  return [showAuthorAvatars(current, authors), change] as const;
}
