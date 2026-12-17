import type { entryPage } from "../en/entryPage";
import type { Translation } from "../namespace";

export default {
  ns: "entryPage",
  reviewed: false,
  text: {
    heading: {
      newNote: "Nueva nota",
      newEvent: "Nuevo evento",
      newLabResults: "Nuevos resultados de laboratorio",
      upcoming: "Evento próximo",
      past: "Evento pasado",
    },
    back: {
      timeline: "Cronología",
      planner: "Planificador",
    },
    deleted: {
      text: "Este registro se eliminó.",
      backTo: {
        timeline: "Volver a la cronología",
        planner: "Volver al Planificador",
        provider: "Volver al profesional de salud",
        todo: "Volver a la tarea",
      },
    },
    earlierNotes: "Notas anteriores (solo lectura: continúan en el nuevo evento)",
    editorLabel: {
      note: "Texto de la nota",
      event: "Texto del evento",
      labResults: "Texto de los resultados de laboratorio",
    },
    actionsLabel: {
      note: "Acciones de esta nota",
      event: "Acciones de este evento",
      labResults: "Acciones de estos resultados de laboratorio",
    },
    viewOnly: "Puedes ver esto",
    titleLabel: "Título",
    suggestedTitles: "Títulos sugeridos",
    saved: {
      note: "Nota guardada",
      event: "Evento guardado",
      labResults: "Resultados de laboratorio guardados",
    },
    fieldsLost: {
      note: "Ya no puedes cambiar el título ni la hora de esta nota. Un cambio que no habías terminado no se guardó.",
      event:
        "Ya no puedes cambiar el título, la hora ni el lugar de este evento. Un cambio que no habías terminado no se guardó.",
      labResults:
        "Ya no puedes cambiar el título ni la hora de estos resultados de laboratorio. Un cambio que no habías terminado no se guardó.",
      ok: "Aceptar",
    },
    repeatLost: {
      text: "Ya no puedes hacer que los eventos se repitan, así que este no se repetirá.",
      ok: "Aceptar",
    },
    providersLost: {
      text: "No puedes vincular profesionales de salud a los eventos, así que este no tendrá ninguno.",
      ok: "Aceptar",
    },
    onlyEventsRepeat: "Solo los eventos se repiten",
    cancelled: {
      title: "Cancelado",
      undo: "Deshacer cancelación",
    },
    mention: {
      notStored: "No se pudo guardar este registro, así que no se vinculó al profesional de salud.",
      failed: "No se pudo vincular al profesional de salud. Inténtalo de nuevo.",
    },
    print: {
      when: "{{kind}} · {{when}}",
      place: "Lugar: {{place}}",
      placeFrom: "Lugar: {{place}} (de {{provider}})",
      with: "Con: {{names}}",
    },
  },
} satisfies Translation<typeof entryPage>;
