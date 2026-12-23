import type { ContactDifference } from "../settings/members/ContactNotice";

import { useEffect, useState } from "react";
import { rpc } from "~/lib/core/rpc";
import { noDifferences } from "../settings/members/memberActions";

const NONE: ContactDifference[] = [];

/**
 * What the group sees of you that differs from your account's
 * (`me.contactNotices`): asked once the page is up, which is whole without
 * it, and again whenever `loaded` (the loader's answer) is new, as after you
 * answered one. None while it isn't known, or for `forUser` null (offline, or
 * someone else's page).
 */
export function useDifferences(groupId: string, forUser: string | null, loaded: unknown) {
  const [found, setFound] = useState(NONE);
  useEffect(() => {
    if (!forUser) return;
    let live = true;
    void rpc.me
      .contactNotices({ groupId }, { context: { forUser } })
      .catch(noDifferences)
      .then((differences) => live && setFound(differences));
    return () => {
      live = false;
    };
  }, [groupId, forUser, loaded]);
  return forUser ? found : NONE;
}
