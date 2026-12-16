import type { todoPages } from "../en/todoPages";
import type { Translation } from "../namespace";

export default {
  ns: "todoPages",
  reviewed: false,
  text: {
    list: {
      title: "Tareas",
      done: "Hechas",
      showMore: "Mostrar más",
    },
    filters: {
      search: "Buscar tareas",
      placeholder: "Escribe para buscar tareas",
      label: "Filtrar tareas",
    },
    sheet: {
      addTitle: "Agregar una tarea",
      editTitle: "Editar tarea",
    },
    form: {
      todo: "Tarea",
      placeholder: "p. ej., Llamar a la farmacia",
      due: "Fecha límite",
      time: "Hora",
    },
    assignee: {
      legend: "Asignada a",
      label: "Asignar a",
      placeholder: "Sin asignar: cualquiera puede hacerla",
      noMembers: "Ningún miembro coincide",
      create: 'Asignar a "{{name}}" (no está en el grupo)',
      outside: "{{name}} (no está en el grupo)",
      clear: "Quitar la persona asignada",
      nobody: "Sin asignar (cualquiera)",
    },
    repeat: {
      legend: "Repetición",
      none: "No se repite",
      some: "Se repite",
      button: "Repetición: {{label}}",
      needsDay: "Elige una fecha límite para repetirla",
    },
    links: {
      title: "Vinculada con",
      provider: "Profesional de salud",
      medication: "Medicamento",
      chosenProvider: "Profesional de salud elegido",
      chosenMedication: "Medicamento elegido",
      removed: "Elemento eliminado",
      cancelled: "{{name}} (cancelado)",
      remove: "Quitar el vínculo con {{name}}",
      stopped: "Suspendido el {{date}}",
      eventChip: "{{title}} · {{when}}",
      eventWhen: "{{day}} {{time}}",
      eventAllDay: "{{day}} · Todo el día",
      saveFailed: "No se guardó. Inténtalo de nuevo.",
    },
    page: {
      back: {
        timeline: "Cronología",
        todos: "Tareas",
        todo: "Tarea",
        planner: "Planificador",
        search: "Buscar",
        provider: "Profesional de salud",
        medication: "Medicamento",
        note: "Nota",
        event: "Evento",
      },
      backTo: { timeline: "Volver a la cronología", todos: "Volver a las tareas" },
      deleted: "Se eliminó esta tarea.",
      details: { title: "Detalles", assigned: "Asignada a", due: "Fecha límite" },
      due: {
        none: "Sin fecha límite",
        at: "{{day}} a las {{time}}",
      },
      doneBy: "Hecha por {{name}} · {{day}} a las {{time}}",
      doneByMe: "Hecha por ti · {{day}} a las {{time}}",
      someone: "alguien",
      badge: { done: "Hecha", overdue: "Vencida" },
      status: {
        title: "Estado",
        waiting_one: "{{done}} de {{count}} paso hecho. Queda hecha cuando se complete.",
        waiting_many: "{{done}} de {{count}} de pasos hechos. Queda hecha cuando se completen todos.",
        waiting_other: "{{done}} de {{count}} pasos hechos. Queda hecha cuando se completen todos.",
      },
      subtasks: "Pasos",
      notes: {
        title: "Notas",
        writer:
          "Compartidas con el grupo de cuidado: lo que dijo la farmacia, cifras, lo que falta por hacer.",
        reader: "Compartidas con el grupo de cuidado. Puedes ver estas notas.",
        label: "Notas sobre {{title}}",
      },
    },
  },
} satisfies Translation<typeof todoPages>;
