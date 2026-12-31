import { createContext, type ReactNode } from "react";

/** Draws the dialog where someone asks for an account: there from the start, closed, and opened by the page. */
export type AskToJoinDialog = (page: { openedHere: boolean; onClosed: () => void }) => ReactNode;

/**
 * The form sign-in's Ask to join opens. The product's own, so its root passes it in, in the app's build
 * only: with none, sign-in has no such link.
 */
export const AskToJoin = createContext<AskToJoinDialog | null>(null);
