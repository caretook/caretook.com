import { useSyncState } from "./index";

/**
 * Whether this device reaches the server now (PowerSync's connection), for
 * the online-only edit controls. False until the connection is known.
 */
export function useOnline() {
  return useSyncState()?.connected ?? false;
}
