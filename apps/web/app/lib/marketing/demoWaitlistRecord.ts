import { readItem, writeItem } from "../auth/storedItem";

// What this device remembers about the demo's waitlist: that an account joined from the app
// (`DemoWaitlist`), and that the start page's box was ticked here (`DemoStart`), before there is an
// account to name. Only the demo build reaches this module.

const joinedKey = (userId: string) => `caretook:demo-waitlist:${userId}`;
const TICKED_KEY = "caretook:demo-waitlist-ticked";

/** Whether this account joined from the app, on this device. */
export const joinedInApp = (userId: string) => readItem(joinedKey(userId)) !== null;
export const keepJoinedInApp = (userId: string) => writeItem(joinedKey(userId), "1");

/** Whether the start page's waitlist box was sent ticked from this device. */
export const tickedAtStart = () => readItem(TICKED_KEY) !== null;
export const keepTickedAtStart = () => writeItem(TICKED_KEY, "1");
