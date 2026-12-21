// The kit's main entry: every primitive. `@caretook/ui/plain` is the light one
// (no React Aria); `tooltip` has its own.

export { KIT_WORDS, KitProvider, useErrorText, useKitText } from "./kit";
export type { ErrorText, KitSettings, KitWords } from "./kit";
export { useViewportInsets } from "./viewport";
export type { ViewportInsets } from "./viewport";
export { isSamePage, samePageState } from "./samePage";
