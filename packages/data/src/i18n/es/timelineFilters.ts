import type { timelineFilters } from "../en/timelineFilters";
import type { Translation } from "../namespace";

export default {
  ns: "timelineFilters",
  reviewed: false,
  text: {
    title: "Filtrar registros",
    any: {
      kind: "Todos los tipos",
      when: "Cualquier fecha",
      loggedBy: "Cualquiera",
      involved: "Cualquiera",
      tag: "Cualquier etiqueta",
    },
    sections: { when: "Cuándo", loggedBy: "Registrado por", involved: "Participa" },
    when: {
      last7d: "Últimos 7 días",
      last30d: "Últimos 30 días",
      last3m: "Últimos 3 meses",
      custom: "Fechas personalizadas",
    },
    former: "Exmiembro",
    removedSymptom: "Síntoma eliminado",
    day: {
      goTo: "Ir a un día",
      label: "Día",
      future: "La cronología termina hoy.",
      go: "Ir",
      word: "Fecha",
    },
    search: {
      open: "Buscar registros",
      placeholder: "Escribe para buscar en la cronología",
      word: "Buscar",
      chip: "Coincide con “{{text}}”",
      chipName: "Coincide con “{{text}}”: quitar la búsqueda",
      end: "Esas son todas las coincidencias.",
      preparing: "Preparando la búsqueda…",
      unavailable: "La búsqueda no está disponible en este dispositivo.",
      exclusionsOnly: "Agrega una palabra para buscar: solo con exclusiones no hay coincidencias.",
      match_one: "{{count}} registro coincide con “{{text}}”.",
      match_many: "{{count}} registros coinciden con “{{text}}”.",
      match_other: "{{count}} registros coinciden con “{{text}}”.",
      matchMore: "{{count}}+ registros coinciden con “{{text}}”.",
    },
    view: {
      daySummaries: "Resúmenes del día",
      on: { label: "Activados", description: "Lo que más resalta cada día" },
      off: { label: "Apagados", description: "Sin resúmenes" },
      authorAvatars: "Avatares de autor",
      show: { label: "Mostrar", description: "Quién hizo cada registro" },
      hide: { label: "Ocultar", description: "Sin avatares en los registros" },
    },
  },
} satisfies Translation<typeof timelineFilters>;
