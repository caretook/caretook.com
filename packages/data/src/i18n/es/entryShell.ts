import type { entryShell } from "../en/entryShell";
import type { Translation } from "../namespace";

export default {
  ns: "entryShell",
  reviewed: false,
  text: {
    titleField: {
      title: "Título",
      add: "Agrega un título",
      enterToSave: "Escribe un título para guardar",
    },
    removedCondition: "Afección eliminada",
    removedChange: "{{name}}: hubo un cambio",
  },
} satisfies Translation<typeof entryShell>;
