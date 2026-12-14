import type { problemReport } from "../en/problemReport";
import type { Translation } from "../namespace";

export default {
  ns: "problemReport",
  reviewed: false,
  text: {
    refusedToast:
      "No se pudo enviar un informe de problemas. Lo que escribiste sigue en este dispositivo. Puedes escribirnos a {{email}}.",
  },
} satisfies Translation<typeof problemReport>;
