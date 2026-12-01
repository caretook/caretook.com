import type { ActionResult } from "~/lib/core/api";
import type { CardAction } from "./calendarPage";

import { rpc } from "~/lib/core/rpc";
import { asShownTo } from "../members/forUser";

// The Calendar feed card's posts: make,
// replace and stop the member's feed through `calendars.feed.*`. Making or
// replacing it answers with the new URL, which is shown once: only its hash
// is kept on the server.

/** What the feed's posts answer: `feedUrl` after a create or regenerate. */
export type FeedActionResult = ActionResult & { feedUrl?: string };

const create: CardAction = async ({ groupId, form }): Promise<FeedActionResult> => {
  const { url } = await rpc.calendars.feed.create({ groupId }, asShownTo(form));
  return { ok: true, feedUrl: url };
};

const rotate: CardAction = async ({ groupId, form }): Promise<FeedActionResult> => {
  const { url } = await rpc.calendars.feed.rotate({ groupId }, asShownTo(form));
  return { ok: true, feedUrl: url };
};

const revoke: CardAction = async ({ groupId, form }): Promise<FeedActionResult> => {
  await rpc.calendars.feed.revoke({ groupId }, asShownTo(form));
  return { ok: true };
};

export const FEED_ACTIONS = { feedCreate: create, feedRotate: rotate, feedRevoke: revoke } as const;
