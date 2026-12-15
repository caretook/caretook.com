import { saveSettings, useCachedSettings } from "~/lib/app-shell/me";

/**
 * The filter sheet's "Keep sections open" switch, per user (`filterSectionsOpen`
 * in `user.preferences`, off by default). It reads the settings store
 * (`useCachedSettings`), which a change publishes to at once, so the switch
 * moves straight away; offline, it's saved on the next online visit (see
 * `saveSettings`). The sheet takes the pair as `keepOpen` and `onKeepOpenChange`.
 */
export function useFilterSectionsOpen(userId: string) {
  const keepOpen = useCachedSettings(userId).filterSectionsOpen ?? false;
  const changeKeepOpen = (next: boolean) => {
    saveSettings(userId, { filterSectionsOpen: next }).catch(() => undefined);
  };
  return [keepOpen, changeKeepOpen] as const;
}
