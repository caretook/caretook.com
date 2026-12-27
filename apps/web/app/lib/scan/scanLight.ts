/**
 * TRY ONLY: the phone's light is on as the scanner opens (the user, 2026-12-27: "I think we should turn it on and
 * suggest turning it off for glossy displays or labels"). The camera for devices alone (`DisplayCamera`) asks for
 * none. Turned off, it stays off until the scanner closes.
 */
export const LIGHT_AT_OPEN = true;

/** How long the hint beside the light's button stays, unless the button is used first. */
export const LIGHT_HINT_MS = 6000;
