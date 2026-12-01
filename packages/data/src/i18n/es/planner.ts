import type { planner } from "../en/planner";
import type { Translation } from "../namespace";

export default {
  ns: "planner",
  reviewed: false,
  text: {
    emptyUpcoming: {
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
  },
} satisfies Translation<typeof planner>;
