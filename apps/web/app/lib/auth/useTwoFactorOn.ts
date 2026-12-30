import { useSyncExternalStore } from "react";
import { cachedSessionUser, onSessionUser } from "./session";

/** Whether two-factor is on for the signed-in user, as this page last learned; live. `loaded`: the loader's answer. */
export const useTwoFactorOn = (userId: string, loaded: boolean) =>
  useSyncExternalStore(
    onSessionUser,
    () => {
      const cached = cachedSessionUser();
      return cached?.id === userId ? cached.twoFactorEnabled === true : loaded;
    },
    () => loaded,
  );
