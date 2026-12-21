import { readItem, writeItem } from "./storedItem";

// Whether this browser holds a passkey of an account's: a mark per account,
// since a browser can't list its passkeys. Set when a passkey is added here or
// signs in here; cleared when the account's list comes back empty (Account
// settings' Passkeys card). The offer after sign-in (/passkey-offer) skips a
// marked account. It outlives sign-out on purpose: it says what the device
// holds, not who is signed in, and names no one but by id.

const PREFIX = "caretook:passkeyHere:";

/** Marks this browser as holding a passkey of `userId`'s. */
export const markPasskeyHere = (userId: string) => writeItem(`${PREFIX}${userId}`, "1");

/** Whether this browser holds a passkey of `userId`'s, as far as it knows. */
export const passkeyHere = (userId: string) => readItem(`${PREFIX}${userId}`) === "1";

/** Forgets the mark: `userId` has no passkey left. */
export const clearPasskeyHere = (userId: string) => writeItem(`${PREFIX}${userId}`, null);

/** Whether this browser can use passkeys at all. */
export const passkeysSupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window;

/** Whether the email box can offer this device's passkeys as it fills (conditional mediation). */
export const passkeyAutofillSupported = async () => {
  if (!passkeysSupported()) return false;
  try {
    return (await PublicKeyCredential.isConditionalMediationAvailable?.()) === true;
  } catch (error) {
    // The browser broke its own check: no autofill, said once here.
    console.warn("Couldn't ask whether this browser offers passkeys as you type", error);
    return false;
  }
};

/** Whether this device can make a passkey of its own (Face ID, Touch ID, Windows Hello). */
export const platformPasskeySupported = async () => {
  // Passkeys are web only: the native app makes none (B-3115).
  if (import.meta.env.BUILD_TARGET === "native" || !passkeysSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (error) {
    // The browser broke its own check: no passkey offer, said once here.
    console.warn("Couldn't ask whether this device can make a passkey", error);
    return false;
  }
};
