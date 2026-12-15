import type { importText } from "../en/importText";
import type { Translation } from "../namespace";

export default {
  ns: "importText",
  reviewed: false,
  text: {
    action: "Importar de otro grupo",
    title: "Importar profesionales de salud",
    fromGroup: "De {{group}}",
    alreadyHere: "Ya está aquí",
    notesStayIn: "Las notas del profesional de salud se quedan en {{group}}.",
    button: "Importar {{number}}",
    providers_one: "{{count}} profesional de salud",
    providers_many: "{{count}} profesionales de salud",
    providers_other: "{{count}} profesionales de salud",
    practices_one: "{{count}} consultorio",
    practices_many: "{{count}} consultorios",
    practices_other: "{{count}} consultorios",
    imported_one: "Se importó {{items}}.",
    imported_many: "Se importaron {{items}}.",
    imported_other: "Se importaron {{items}}.",
    skipped_one: "{{count}} ya estaba aquí.",
    skipped_many: "{{count}} ya estaban aquí.",
    skipped_other: "{{count}} ya estaban aquí.",
    nothing: "No se importó nada.",
    nothingSkipped_one: "No se importó nada: {{count}} ya estaba aquí.",
    nothingSkipped_many: "No se importó nada: {{count}} ya estaban aquí.",
    nothingSkipped_other: "No se importó nada: {{count}} ya estaban aquí.",
    copy: {
      action: "Copiar a otro grupo",
      title: "Copiar {{name}}",
      button: "Copiar",
      done: "Se copió en {{group}}.",
      alreadyIn: "Ya está en {{group}}. No se copió nada.",
    },
  },
} satisfies Translation<typeof importText>;
