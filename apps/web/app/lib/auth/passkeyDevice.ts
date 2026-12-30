// What this browser and device can do with passkeys.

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
