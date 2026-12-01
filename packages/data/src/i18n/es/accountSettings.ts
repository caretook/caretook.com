import type { accountSettings } from "../en/accountSettings";
import type { Translation } from "../namespace";

export default {
  ns: "accountSettings",
  reviewed: false,
  text: {
    twoFactor: {
      qrCode: "Código QR para tu aplicación de autenticación",
    },
  },
} satisfies Translation<typeof accountSettings>;
