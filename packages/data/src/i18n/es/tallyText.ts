import type { tallyText } from "../en/tallyText";
import type { Translation } from "../namespace";

export default {
  ns: "tallyText",
  reviewed: false,
  text: {
    todo: {
      ticked_one: "Hecha: {{count}} tarea",
      ticked_many: "Hechas: {{count}} de tareas",
      ticked_other: "Hechas: {{count}} tareas",
      open_one: "{{count}} tarea",
      open_many: "{{count}} de tareas",
      open_other: "{{count}} tareas",
      deleted: "Se eliminó: {{title}}",
      deletedWith_one: "Se eliminó: {{title}} y {{count}} subtarea",
      deletedWith_many: "Se eliminó: {{title}} y {{count}} de subtareas",
      deletedWith_other: "Se eliminó: {{title}} y {{count}} subtareas",
    },
    entry: { choice: "{{kind}} · {{day}}" },
    tag: {
      more_one: "{{count}} etiqueta más",
      more_many: "{{count}} de etiquetas más",
      more_other: "{{count}} etiquetas más",
      noRecords: "ningún elemento",
      records_one: "{{count}} elemento",
      records_many: "{{count}} de elementos",
      records_other: "{{count}} elementos",
      deleteUnused: "No está en ningún elemento. Se elimina para todas las personas del grupo.",
      delete_one:
        "Se quita de {{count}} elemento, para todas las personas del grupo. El elemento se conserva.",
      delete_many:
        "Se quita de {{count}} de elementos, para todas las personas del grupo. Los elementos se conservan.",
      delete_other:
        "Se quita de {{count}} elementos, para todas las personas del grupo. Los elementos se conservan.",
    },
  },
} satisfies Translation<typeof tallyText>;
