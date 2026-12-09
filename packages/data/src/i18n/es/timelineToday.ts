import type { timelineToday } from "../en/timelineToday";
import type { Translation } from "../namespace";

export default {
  ns: "timelineToday",
  reviewed: false,
  text: {
    toggle: { full: "Aplicación completa", easy: "Modo fácil" },
    header: { today: "Hoy" },
    now: {
      heading: "Próximamente",
      dueList: "Para ahora",
      overdueLine: "Con retraso: {{pass}} · {{medications}}",
      dueLine: "Toca ahora: {{pass}} · {{medications}}",
    },
    next: { list: "Lo próximo", seeAll: "Ver todo" },
    tiles: { label: "Registrar algo", choose: "Elegir los botones" },
    todos: { heading: "Mis tareas", seeAll: "Ver todo", seeAllCount: "Ver las {{count}} tareas" },
    removeLast: "Quitar mi último registro",
    live: {
      region: "En vivo ahora",
      more: "+{{count}} más",
      join: "Unirse",
      joinTitle: "Unirse a {{title}}",
    },
    card: {
      heading: "Hoy",
      latestVitals: "Últimos signos vitales:",
      seeAllPlanner: "Ver todo en el Planificador",
      seeAllTodos: "Ver todas las tareas",
      seeAllMedications: "Ver todos los medicamentos",
      openNext: "{{text}}: abrir {{title}}",
      openDose: "{{title}}: abrir la hoja de dosis",
      givenAll: "Todo dado",
    },
    row: {
      seeAll: "Ver todo",
      showAll: "Mostrar todo",
      showLess: "Mostrar menos",
      status: { error: "Urgente", warning: "Requiere atención", info: "Pronto" },
    },
    summary: {
      overdue: "{{count}} con retraso",
      soon: "{{count}} por vencer",
      event_one: "{{count}} evento",
      event_many: "{{count}} eventos",
      event_other: "{{count}} eventos",
      meds: "Medicamentos {{time}}",
      todoToday_one: "{{count}} tarea hoy",
      todoToday_many: "{{count}} tareas hoy",
      todoToday_other: "{{count}} tareas hoy",
    },
  },
} satisfies Translation<typeof timelineToday>;
