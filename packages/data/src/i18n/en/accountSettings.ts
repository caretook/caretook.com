import { defineNamespace } from "../namespace";

// Account settings.
export const accountSettings = defineNamespace("accountSettings", {
  twoFactor: {
    qrCode: "QR code for your authenticator app",
    grace:
      "From {{date}}, managing people and group settings, or starting a care group, will wait until you turn on two-factor sign-in. Logging care never waits.",
    required:
      "Managing people and group settings, or starting a care group, waits until you turn on two-factor sign-in. Logging care never waits.",
    open: "Set it up",
  },
});
