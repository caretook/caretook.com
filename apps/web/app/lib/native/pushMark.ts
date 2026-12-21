import { readItem, writeItem } from "../auth/storedItem";

// Whether this phone's event reminders are on, as the app last left them: a
// mark in localStorage, never the token. It lets the app register again when
// Apple or Google changes the token, and say the switch is on when the token
// can't be read. Whoever signs out takes it with them (`endNativePush`).

const KEY = "caretook:push-reminders";

export const pushMarked = () => readItem(KEY) === "on";
export const markPush = (on: boolean) => writeItem(KEY, on ? "on" : null);
