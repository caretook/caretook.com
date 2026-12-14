import { createContext, useContext } from "react";

/**
 * The commit the server was built from, for root.tsx's `<meta>`: from
 * entry.server.tsx, and empty in the browser (as `CspContext` is). It's in the
 * page, never in client code: there it would rename the hashed files on every
 * commit, and show an update notice for a build that changed nothing.
 */
export const AppVersionContext = createContext<string | undefined>(undefined);

export const useAppVersion = () => useContext(AppVersionContext);

/** The `<meta>`'s name. */
export const APP_VERSION_META = "app-version";
