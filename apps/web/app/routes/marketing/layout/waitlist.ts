import { createContext } from "react";

// The header on signed-out account pages keeps its link to /#waitlist.
export const OpenWaitlist = createContext<(() => void) | null>(null);
