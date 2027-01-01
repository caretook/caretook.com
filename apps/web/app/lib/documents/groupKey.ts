import { rpc } from "../core/rpc";
import { fromBase64Url } from "./documentFile";
import { inTime } from "./inTime";

// The group's file key on this device: fetched once per group while the page
// lives, kept in memory only (never stored, never logged), and forgotten when
// the user's data is (`forgetUserData`).

const groupKeys = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

/**
 * The group's file key: asked of the server the first time, then kept in
 * memory. A failed ask, or one with no answer in time, is forgotten, so the next call tries again.
 */
export const groupKeyFor = (groupId: string) => {
  let key = groupKeys.get(groupId);
  if (!key) {
    const asked = inTime((signal) => rpc.documents.groupKey({ groupId }, { signal })).then(
      ({ key: encoded }) => fromBase64Url(encoded),
    );
    groupKeys.set(groupId, asked);
    // Only this ask's entry goes: a later one, made after a forget, stays.
    asked.catch(() => {
      if (groupKeys.get(groupId) === asked) groupKeys.delete(groupId);
    });
    key = asked;
  }
  return key;
};

/** Forgets every group key this tab holds; the next `groupKeyFor` asks the server again. */
export const forgetGroupKeys = () => {
  groupKeys.clear();
};
