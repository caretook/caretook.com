import type { entryPage } from "../en/entryPage";
import type { Translation } from "../namespace";

export default {
  ns: "entryPage",
  reviewed: false,
  text: {
    repeatLost: {
      text: "Ya no puedes hacer que los eventos se repitan, así que este no se repetirá.",
      ok: "Aceptar",
    },
    providersLost: {
      text: "No puedes vincular profesionales de salud a los eventos, así que este no tendrá ninguno.",
      ok: "Aceptar",
    },
  },
} satisfies Translation<typeof entryPage>;
