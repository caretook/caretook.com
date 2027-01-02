import type { tags } from "../en/tags";
import type { Translation } from "../namespace";

export default {
  ns: "tags",
  reviewed: false,
  text: {
    chips: {
      label: "Etiquetas",
      none: "Ninguna",
      add: "Agregar etiqueta",
      remove: "Quitar la etiqueta {{name}}",
      removed: "Se quitó la etiqueta: {{name}}",
    },
    held: {
      notAdded: "Se guardó, pero sin sus etiquetas.",
      someNotAdded: "Se guardó, pero sin algunas de sus etiquetas.",
    },
    menu: {
      manage: "Administrar etiquetas",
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
      message_two:
        "“{{into}}” se agrega a los dos elementos con la etiqueta “{{from}}”, para todas las personas del grupo, y “{{from}}” se elimina.",
      message_many:
        "“{{into}}” se agrega a los {{count}} de elementos con la etiqueta “{{from}}”, para todas las personas del grupo, y “{{from}}” se elimina.",
      message_other:
        "“{{into}}” se agrega a los {{count}} elementos con la etiqueta “{{from}}”, para todas las personas del grupo, y “{{from}}” se elimina.",
      unused: "Ningún elemento tiene la etiqueta “{{from}}”, así que solo se elimina.",
      confirm: "Combinar etiquetas",
      into: "Combinar con",
      intoUnchosen: "Elige una etiqueta",
    },
    settings: {
      title: "Etiquetas",
      section: "Configuración del grupo",
      description:
        "La única lista de etiquetas del grupo de cuidado, compartida por todas las personas del grupo. Las etiquetas se usan en registros de la cronología, tareas, contactos y medicamentos.",
      list: "Las etiquetas del grupo",
      empty: "Todavía no hay etiquetas. Agrega una con “Agregar etiqueta” en cualquier elemento.",
      items_one: "{{count}} elemento",
      items_many: "{{count}} de elementos",
      items_other: "{{count}} elementos",
      itemsLink_one: "{{count}} elemento con la etiqueta {{name}}, en la búsqueda",
      itemsLink_many: "{{count}} de elementos con la etiqueta {{name}}, en la búsqueda",
      itemsLink_other: "{{count}} elementos con la etiqueta {{name}}, en la búsqueda",
      edit: "Editar {{name}}",
      name: "Nombre",
      colorField: "Color",
      actions: "Acciones para {{name}}",
      merge: "Combinar con otra etiqueta",
      delete: "Eliminar",
      color: {
        coral: "Coral",
        ochre: "Ocre",
        moss: "Musgo",
        fern: "Helecho",
        jade: "Jade",
        sky: "Cielo",
        blue: "Azul",
        violet: "Violeta",
        orchid: "Orquídea",
        rose: "Rosa",
      },
    },
  },
} satisfies Translation<typeof tags>;
