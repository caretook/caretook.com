import type { search } from "../en/search";
import type { Translation } from "../namespace";

export default {
  ns: "search",
  reviewed: false,
  text: {
    title: "Búsqueda",
    field: {
      label: "Buscar en {{name}}",
      placeholder: "Buscar en todo",
    },
    status: {
      unavailable: "La búsqueda no está disponible en este dispositivo por ahora.",
      preparing: "Preparando la búsqueda…",
      onlyExclusions:
        "Agrega una palabra para buscar: una búsqueda con solo exclusiones (-palabra) no encuentra nada.",
    },
    filter: "Filtrar la búsqueda",
    period: {
      label: "Cuándo",
      help: "Solo los registros de la cronología tienen fecha, así que solo se buscan ellos.",
    },
    tags: {
      legend: "Etiqueta",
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
        member: "Persona quitada",
        provider: "Profesional de salud eliminado",
        medication: "Medicamento eliminado",
        condition: "Afección eliminada",
        home: "Dirección eliminada",
      },
      gone: {
        member: "Esta persona ya no está en el grupo de cuidado, así que no hay nada que mostrar.",
        provider:
          "Este profesional de salud se eliminó del grupo de cuidado, así que no hay nada que mostrar.",
        medication: "Este medicamento se eliminó del grupo de cuidado, así que no hay nada que mostrar.",
        condition: "Esta afección se eliminó del grupo de cuidado, así que no hay nada que mostrar.",
        home: "La dirección de la casa se eliminó, así que no hay nada que mostrar.",
      },
    },
  },
} satisfies Translation<typeof search>;
