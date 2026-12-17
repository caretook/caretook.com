import type { planner } from "../en/planner";
import type { Translation } from "../namespace";

export default {
  ns: "planner",
  reviewed: false,
  text: {
    emptyUpcoming: {
      everyone: {
        all: {
          plain: "No hay eventos ni tareas próximos.",
          author: "No hay eventos ni tareas próximos creados por {{author}}.",
          tag: "No hay eventos ni tareas próximos con la etiqueta “{{tag}}”.",
          text: "No hay eventos ni tareas próximos que coincidan con “{{text}}”.",
          authorTag: "No hay eventos ni tareas próximos creados por {{author}} con la etiqueta “{{tag}}”.",
          authorText:
            "No hay eventos ni tareas próximos creados por {{author}} que coincidan con “{{text}}”.",
          tagText:
            "No hay eventos ni tareas próximos con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
          authorTagText:
            "No hay eventos ni tareas próximos creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        },
        event: {
          plain: "No hay eventos próximos.",
          author: "No hay eventos próximos creados por {{author}}.",
          tag: "No hay eventos próximos con la etiqueta “{{tag}}”.",
          text: "No hay eventos próximos que coincidan con “{{text}}”.",
          authorTag: "No hay eventos próximos creados por {{author}} con la etiqueta “{{tag}}”.",
          authorText: "No hay eventos próximos creados por {{author}} que coincidan con “{{text}}”.",
          tagText: "No hay eventos próximos con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
          authorTagText:
            "No hay eventos próximos creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        },
        todos: {
          plain: "No hay tareas próximas.",
          author: "No hay tareas próximas creadas por {{author}}.",
          tag: "No hay tareas próximas con la etiqueta “{{tag}}”.",
          text: "No hay tareas próximas que coincidan con “{{text}}”.",
          authorTag: "No hay tareas próximas creadas por {{author}} con la etiqueta “{{tag}}”.",
          authorText: "No hay tareas próximas creadas por {{author}} que coincidan con “{{text}}”.",
          tagText: "No hay tareas próximas con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
          authorTagText:
            "No hay tareas próximas creadas por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        },
      },
      mine: {
        all: {
          plain: "No tienes eventos ni tareas próximos asignados.",
          author: "No tienes eventos ni tareas próximos asignados y creados por {{author}}.",
          tag: "No tienes eventos ni tareas próximos asignados con la etiqueta “{{tag}}”.",
          text: "No tienes eventos ni tareas próximos asignados que coincidan con “{{text}}”.",
          authorTag:
            "No tienes eventos ni tareas próximos asignados y creados por {{author}} con la etiqueta “{{tag}}”.",
          authorText:
            "No tienes eventos ni tareas próximos asignados y creados por {{author}} que coincidan con “{{text}}”.",
          tagText:
            "No tienes eventos ni tareas próximos asignados con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
          authorTagText:
            "No tienes eventos ni tareas próximos asignados y creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        },
        event: {
          plain: "No tienes eventos próximos asignados.",
          author: "No tienes eventos próximos asignados y creados por {{author}}.",
          tag: "No tienes eventos próximos asignados con la etiqueta “{{tag}}”.",
          text: "No tienes eventos próximos asignados que coincidan con “{{text}}”.",
          authorTag:
            "No tienes eventos próximos asignados y creados por {{author}} con la etiqueta “{{tag}}”.",
          authorText:
            "No tienes eventos próximos asignados y creados por {{author}} que coincidan con “{{text}}”.",
          tagText:
            "No tienes eventos próximos asignados con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
          authorTagText:
            "No tienes eventos próximos asignados y creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        },
        todos: {
          plain: "No tienes tareas próximas asignadas.",
          author: "No tienes tareas próximas asignadas y creadas por {{author}}.",
          tag: "No tienes tareas próximas asignadas con la etiqueta “{{tag}}”.",
          text: "No tienes tareas próximas asignadas que coincidan con “{{text}}”.",
          authorTag:
            "No tienes tareas próximas asignadas y creadas por {{author}} con la etiqueta “{{tag}}”.",
          authorText:
            "No tienes tareas próximas asignadas y creadas por {{author}} que coincidan con “{{text}}”.",
          tagText:
            "No tienes tareas próximas asignadas con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
          authorTagText:
            "No tienes tareas próximas asignadas y creadas por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        },
      },
      unassigned: {
        all: {
          plain: "No hay eventos ni tareas próximos que necesiten a alguien.",
          author: "No hay eventos ni tareas próximos creados por {{author}} que necesiten a alguien.",
          tag: "No hay eventos ni tareas próximos con la etiqueta “{{tag}}” que necesiten a alguien.",
          text: "No hay eventos ni tareas próximos que coincidan con “{{text}}” y que necesiten a alguien.",
          authorTag:
            "No hay eventos ni tareas próximos creados por {{author}} con la etiqueta “{{tag}}” que necesiten a alguien.",
          authorText:
            "No hay eventos ni tareas próximos creados por {{author}} que coincidan con “{{text}}” y que necesiten a alguien.",
          tagText:
            "No hay eventos ni tareas próximos con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
          authorTagText:
            "No hay eventos ni tareas próximos creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
        },
        event: {
          plain: "No hay eventos próximos que necesiten a alguien.",
          author: "No hay eventos próximos creados por {{author}} que necesiten a alguien.",
          tag: "No hay eventos próximos con la etiqueta “{{tag}}” que necesiten a alguien.",
          text: "No hay eventos próximos que coincidan con “{{text}}” y que necesiten a alguien.",
          authorTag:
            "No hay eventos próximos creados por {{author}} con la etiqueta “{{tag}}” que necesiten a alguien.",
          authorText:
            "No hay eventos próximos creados por {{author}} que coincidan con “{{text}}” y que necesiten a alguien.",
          tagText:
            "No hay eventos próximos con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
          authorTagText:
            "No hay eventos próximos creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
        },
        todos: {
          plain: "No hay tareas próximas que necesiten a alguien.",
          author: "No hay tareas próximas creadas por {{author}} que necesiten a alguien.",
          tag: "No hay tareas próximas con la etiqueta “{{tag}}” que necesiten a alguien.",
          text: "No hay tareas próximas que coincidan con “{{text}}” y que necesiten a alguien.",
          authorTag:
            "No hay tareas próximas creadas por {{author}} con la etiqueta “{{tag}}” que necesiten a alguien.",
          authorText:
            "No hay tareas próximas creadas por {{author}} que coincidan con “{{text}}” y que necesiten a alguien.",
          tagText:
            "No hay tareas próximas con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
          authorTagText:
            "No hay tareas próximas creadas por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
        },
      },
    },
    title: "Planificador",
    tabs: {
      label: "Próximos, pasados, tareas o etiquetas",
      upcoming: "Próximos",
      past: "Pasados",
      todos: "Tareas",
      tags: "Etiquetas",
    },
    add: { label: "Agregar", event: "Evento", todo: "Tarea" },
    list: { upcoming: "Próximos", past: "Pasados" },
    filters: {
      search: "Buscar en el Planificador",
      placeholder: {
        upcoming: "Escribe para buscar en Próximos",
        past: "Escribe para buscar eventos y tareas pasados",
        tags: "Escribe para buscar etiquetas",
      },
      upcoming: "Filtrar el Planificador",
      past: "Filtrar eventos y tareas pasados",
      tags: "Filtrar etiquetas",
    },
    show: { all: "Todo", event: "Eventos", todos: "Tareas" },
    row: { call: "Llamar", directions: "Cómo llegar", directionsTo: "Cómo llegar a {{place}}" },
    pastEnd: {
      all: "Ese es el primer evento o tarea hecha",
      event: "Ese es el primer evento",
      todos: "Esa es la primera tarea hecha",
    },
    names: { you: "tú", former: "Exmiembro" },
    tagsTab: {
      kind: { entry: "Cronología", todo: "Tareas", provider: "Profesionales", medication: "Medicamentos" },
      noItems: "Sin elementos",
      items_one: "{{count}} elemento",
      items_many: "{{count}} de elementos",
      items_other: "{{count}} elementos",
      seeAll: "Ver los {{count}}<hidden> con la etiqueta {{name}}</hidden>",
      noMatch: "Ninguna etiqueta coincide con estos filtros.",
      none: "Aún no hay etiquetas. Agrega una con “Agregar etiqueta” en cualquier registro.",
    },
    emptyPast: {
      all: {
        plain: "Todavía no hay eventos pasados ni tareas hechas.",
        author: "No hay eventos pasados ni tareas hechas creados por {{author}}.",
        tag: "No hay eventos pasados ni tareas hechas con la etiqueta “{{tag}}”.",
        text: "No hay eventos pasados ni tareas hechas que coincidan con “{{text}}”.",
        authorTag:
          "No hay eventos pasados ni tareas hechas creados por {{author}} con la etiqueta “{{tag}}”.",
        authorText:
          "No hay eventos pasados ni tareas hechas creados por {{author}} que coincidan con “{{text}}”.",
        tagText:
          "No hay eventos pasados ni tareas hechas con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        authorTagText:
          "No hay eventos pasados ni tareas hechas creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
      },
      event: {
        plain: "Todavía no hay eventos pasados.",
        author: "No hay eventos pasados creados por {{author}}.",
        tag: "No hay eventos pasados con la etiqueta “{{tag}}”.",
        text: "No hay eventos pasados que coincidan con “{{text}}”.",
        authorTag: "No hay eventos pasados creados por {{author}} con la etiqueta “{{tag}}”.",
        authorText: "No hay eventos pasados creados por {{author}} que coincidan con “{{text}}”.",
        tagText: "No hay eventos pasados con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        authorTagText:
          "No hay eventos pasados creados por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
      },
      todos: {
        plain: "Todavía no hay tareas hechas.",
        author: "No hay tareas hechas creadas por {{author}}.",
        tag: "No hay tareas hechas con la etiqueta “{{tag}}”.",
        text: "No hay tareas hechas que coincidan con “{{text}}”.",
        authorTag: "No hay tareas hechas creadas por {{author}} con la etiqueta “{{tag}}”.",
        authorText: "No hay tareas hechas creadas por {{author}} que coincidan con “{{text}}”.",
        tagText: "No hay tareas hechas con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
        authorTagText:
          "No hay tareas hechas creadas por {{author}} con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
      },
    },
  },
} satisfies Translation<typeof planner>;
