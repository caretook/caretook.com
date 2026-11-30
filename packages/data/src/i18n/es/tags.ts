import type { tags } from "../en/tags";
import type { Translation } from "../namespace";

export default {
  ns: "tags",
  reviewed: false,
  text: {
    chips: {
      label: "Etiquetas",
      add: "Agregar etiqueta",
      remove: "Quitar la etiqueta {{name}}",
      removed: "Se quitó {{name}}",
    },
    picker: {
      title: "Etiquetas: {{record}}",
      find: "Busca una etiqueta",
      findOrAdd: "Busca o agrega una etiqueta",
      add: "Agregar “{{name}}”",
      list: "Las etiquetas del grupo",
      rename: "Cambiar el nombre de {{name}}",
      noMatch: "Ninguna etiqueta coincide.",
      none: "Todavía no hay etiquetas.",
      done: "Listo",
    },
    editor: {
      name: "Cambiar el nombre de “{{name}}”",
      save: "Guardar",
      delete: "Eliminar",
    },
    delete: {
      title: "¿Eliminar la etiqueta “{{name}}”?",
      confirm: "Eliminar etiqueta",
    },
    merge: {
      title: "¿Combinar “{{from}}” con “{{into}}”?",
      titleUnchosen: "¿Combinar “{{from}}” con otra etiqueta?",
      choose: "Elige la etiqueta que la reemplaza.",
      message_one:
        "“{{into}}” se agrega al {{count}} elemento con la etiqueta “{{from}}”, para todas las personas del grupo, y “{{from}}” se elimina.",
      message_many:
        "“{{into}}” se agrega a los {{count}} de elementos con la etiqueta “{{from}}”, para todas las personas del grupo, y “{{from}}” se elimina.",
      message_other:
        "“{{into}}” se agrega a los {{count}} elementos con la etiqueta “{{from}}”, para todas las personas del grupo, y “{{from}}” se elimina.",
      unused: "Ningún elemento tiene la etiqueta “{{from}}”, así que solo se elimina.",
      confirm: "Combinar etiquetas",
      into: "Combinar con",
      intoUnchosen: "Elige una etiqueta",
    },
  },
} satisfies Translation<typeof tags>;
