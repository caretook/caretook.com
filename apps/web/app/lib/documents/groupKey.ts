import { rpc } from "../core/rpc";
import { fromBase64Url } from "./documentFile";

// The group's file key on this device: fetched once per group while the page
// lives, kept in memory only (never stored, never logged).

const groupKeys = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

/**
 * The group's file key: asked of the server the first time, then kept in
 * memory. A failed ask is forgotten, so the next call tries again.
 */
export const groupKeyFor = (groupId: string) => {
  let key = groupKeys.get(groupId);
  if (!key) {
    key = rpc.documents.groupKey({ groupId }).then(({ key: encoded }) => fromBase64Url(encoded));
    groupKeys.set(groupId, key);
    key.catch(() => groupKeys.delete(groupId));
  }
  return key;
};
