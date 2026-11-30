import type { events } from "../en/events";
import type { Translation } from "../namespace";

export default {
  ns: "events",
  reviewed: false,
  text: {
    unnamed: "Evento",
    allDay: "Todo el día",
    now: "Ahora",
    nowUntil: "Ahora · hasta: {{time}}",
    at: "{{day}}, {{time}}",
    atShort: "{{day}}, {{time}}",
    cancelled: "Cancelado",
    cancelledBy: "Cancelado por {{name}}",
    rescheduledTo: "Reprogramado para: {{day}}",
    upcomingEvent: "Próximo evento",
    next: "Próximo: {{title}}",
    more: "+{{count}} más",
    openInMaps: "Abrir {{place}} en mapas",
    schedule: {
      starts: "Empieza",
      ends: "Termina",
      when: "Cuándo",
      day: "Día",
      addEnd: "Agregar hora de fin",
      noEnd: "Sin hora de fin",
    },
    reschedule: {
      title: "Reprogramar {{title}}",
      newTime: "Nueva hora",
      keepOld: "Conservar el anterior como cancelado",
      keepOldHelp:
        "Se queda, tachado, con un enlace al nuevo. Sus notas y profesionales de salud pasan al nuevo.",
      moveHelp: "El evento solo pasa a la nueva hora, con sus notas y profesionales de salud.",
      submit: "Reprogramar",
      busy: "Reprogramando…",
    },
    repeat: {
      title: "Repetición",
      every: "Cada",
      unit: "Unidad",
      days: "En estos días",
      month: "Cada mes",
      ends: "Termina",
      never: "Nunca",
      onDate: "En una fecha",
      lastDay: "Último día",
      next: "Siguientes:",
      done: "Listo",
    },
    series: {
      title: "Editar esta visita y las siguientes",
      name: "Título",
      nameMissing: "Escribe un título",
      startsAt: "Hora",
      place: "Lugar",
      help: "Cambian las visitas a partir de esta. Las pasadas, y las que se cambiaron por separado, se quedan como están.",
      save: "Guardar",
    },
    scope: {
      edit: {
        title: "Cambiar un evento que se repite",
        message:
          "¿Cambiar solo esta visita, o esta y las siguientes? Las visitas pasadas se quedan como estaban.",
      },
      cancel: {
        title: "Cancelar un evento que se repite",
        message:
          "¿Cancelar solo esta visita, o esta y las siguientes? Si eliges también las siguientes, la serie termina aquí.",
      },
      reschedule: {
        title: "Reprogramar un evento que se repite",
        message:
          "¿Cambiar solo esta visita, o esta y las siguientes? Las visitas pasadas se quedan como estaban.",
      },
      delete: {
        title: "Eliminar un evento que se repite",
        message:
          "¿Eliminar solo esta visita, o esta y las siguientes? Si eliges también las siguientes, la serie termina aquí.",
      },
    },
  },
} satisfies Translation<typeof events>;
