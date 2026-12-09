import type { search } from "../en/search";
import type { Translation } from "../namespace";

export default {
  ns: "search",
  reviewed: false,
  text: {
    title: "Búsqueda",
    field: {
      label: "Buscar en {{name}}",
      placeholder: "Busca notas, profesionales de salud, medicamentos, tareas…",
    },
    status: {
      unavailable: "La búsqueda no está disponible en este dispositivo por ahora.",
      preparing: "Preparando la búsqueda…",
      onlyExclusions:
        "Agrega una palabra para buscar: una búsqueda con solo exclusiones (-palabra) no encuentra nada.",
    },
    period: {
      label: "Cuándo",
      help: "Solo los registros de la cronología tienen fecha, así que solo se buscan ellos.",
      any: "Cualquier fecha",
    },
    tags: {
      legend: "Etiqueta",
      find: "Buscar una etiqueta",
      chips: "Etiquetas",
      none: "Ninguna etiqueta coincide.",
    },
    recent: {
      title: "Búsquedas recientes",
      tip: "Consejo: pon una frase entre “comillas” y usa -palabra para excluir los registros que la tengan.",
    },
    results: {
      showAll: "Ver los {{count}}",
      showFewer: "Ver menos",
      seeTimeline: "Ver los {{count}} en la cronología",
      fromNotes: "De las notas: ",
    },
    formerMember: "Exmiembro",
    easy: {
      who: "Quién",
      whoPast: "{{role}} (anterior)",
      schedule: "Dosis y horario",
      status: "Estado",
      since: "Desde",
      note: "Nota",
      goneTitle: {
        provider: "Profesional de salud eliminado",
        medication: "Medicamento eliminado",
        condition: "Afección eliminada",
      },
      gone: {
        provider:
          "Este profesional de salud se eliminó del grupo de cuidado, así que no hay nada que mostrar.",
        medication: "Este medicamento se eliminó del grupo de cuidado, así que no hay nada que mostrar.",
        condition: "Esta afección se eliminó del grupo de cuidado, así que no hay nada que mostrar.",
      },
    },
  },
} satisfies Translation<typeof search>;
