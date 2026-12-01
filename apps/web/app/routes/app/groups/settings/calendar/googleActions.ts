import type { CardAction } from "./calendarPage";

import { rpc } from "~/lib/core/rpc";
import { asShownTo } from "../members/forUser";

/** The Google card's Disconnect (`intent: googleDisconnect`): the calendar stays in Google. */
export const googleDisconnect: CardAction = async ({ groupId, form }) => {
  await rpc.calendars.google.disconnect({ groupId }, asShownTo(form));
  return { ok: true };
};
