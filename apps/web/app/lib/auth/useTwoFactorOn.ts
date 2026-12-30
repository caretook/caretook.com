import { useSyncExternalStore } from "react";
import { onSessionUser, pageSessionUser } from "./session";

/** Whether two-factor is on for the signed-in user, as this page last learned; live. `loaded`: the loader's answer. */
export const useTwoFactorOn = (userId: string, loaded: boolean) =>
  useSyncExternalStore(
    onSessionUser,
    () => {
      const user = pageSessionUser();
      return user?.id === userId ? user.twoFactorEnabled === true : loaded;
    },
    () => loaded,
  );
