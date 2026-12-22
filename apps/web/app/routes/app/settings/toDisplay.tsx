import { Navigate, useLocation } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";

/**
 * An old settings address whose choices are cards on Display: goes there,
 * keeping its search and hash. A component, not a loader's redirect: a
 * loader's request has no hash.
 */
export function ToDisplay() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: appUrls.settings("display"), search, hash }} replace />;
}
