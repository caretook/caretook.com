import type { entrySections } from "../en/entrySections";
import type { Translation } from "../namespace";

export default {
  ns: "entrySections",
  reviewed: false,
  text: {
    time: {
      change: "Cambiar cuándo ocurrió",
      dialog: "Cuándo ocurrió",
    },
    place: {
      label: "Lugar",
      prefix: "Lugar:",
      add: "Agregar un lugar",
      from: "de {{provider}}",
      home: "Casa",
      none: "No hay lugares guardados",
    },
    repeat: {
      none: "No se repite",
      some: "Se repite",
      button: "Repetir: {{label}}",
    },
    providers: {
      linked: "Profesionales de salud vinculados",
      suggested: "Sugeridos",
      suggestedList: "Profesionales de salud sugeridos",
      notSaved: "No se pudo guardar este registro, así que no se vinculó nada.",
    },
    todos: {
      title: "Tareas",
      link: "Vincular una tarea",
      open: "Tareas pendientes",
      done: "Tareas hechas",
      you: "tú",
      former: "Exmiembro",
      empty: {
        note: "No hay tareas vinculadas a esta nota.",
        event: "No hay tareas vinculadas a este evento.",
        labResults: "No hay tareas vinculadas a estos resultados de laboratorio.",
      },
      remove: {
        note: "Quitar “{{title}}” de esta nota",
        event: "Quitar “{{title}}” de este evento",
        labResults: "Quitar “{{title}}” de estos resultados de laboratorio",
      },
      picker: {
        label: "Busca una tarea para vincular",
        placeholder: "Buscar tareas pendientes",
        noMatch: "Ninguna tarea pendiente coincide",
        none: "No hay tareas pendientes para vincular",
      },
    },
    labResults: {
      title: "Resultados",
      none: "No hay resultados de esta prueba.",
    },
    share: {
      label: "Compartir",
      copied: "Enlace copiado",
      failed: "No se pudo copiar el enlace. Cópialo aquí:",
      field: "Enlace a este registro",
    },
    files: {
      title: "Archivos",
      add: "Agregar imagen",
      stack_one: "{{count}} archivo",
      stack_many: "{{count}} archivos",
      stack_other: "{{count}} archivos",
    },
    photo: "Foto",
  },
} satisfies Translation<typeof entrySections>;
