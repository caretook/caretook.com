import { defineNamespace } from "../namespace";

// Account settings.
export const accountSettings = defineNamespace("accountSettings", {
  twoFactor: {
    qrCode: "QR code for your authenticator app",
  },
});
