import type { accountSettings } from "../en/accountSettings";
import type { Translation } from "../namespace";

export default {
  ns: "accountSettings",
  reviewed: false,
  text: {
    twoFactor: {
      qrCode: "Código QR para tu aplicación de autenticación",
      grace:
        "A partir del {{date}}, administrar personas y la configuración del grupo, o crear un grupo de cuidado, tendrá que esperar hasta que actives la verificación en dos pasos. Registrar los cuidados nunca espera.",
      required:
        "Administrar personas y la configuración del grupo, o crear un grupo de cuidado, tiene que esperar hasta que actives la verificación en dos pasos. Registrar los cuidados nunca espera.",
      open: "Configurarla",
    },
  },
} satisfies Translation<typeof accountSettings>;
