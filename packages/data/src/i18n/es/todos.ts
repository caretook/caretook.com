import type { todos } from "../en/todos";
import type { Translation } from "../namespace";

export default {
  ns: "todos",
  reviewed: false,
  text: {
    empty: {
      everyone: {
        plain: "No hay tareas pendientes.",
        tag: "No hay tareas pendientes con la etiqueta “{{tag}}”.",
        text: "No hay tareas pendientes que coincidan con “{{text}}”.",
        tagText: "No hay tareas pendientes con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
      },
      mine: {
        plain: "No tienes tareas asignadas.",
        tag: "No tienes tareas asignadas con la etiqueta “{{tag}}”.",
        text: "No tienes tareas asignadas que coincidan con “{{text}}”.",
        tagText: "No tienes tareas asignadas con la etiqueta “{{tag}}” que coincidan con “{{text}}”.",
      },
      unassigned: {
        plain: "No hay tareas que necesiten a alguien.",
        tag: "No hay tareas con la etiqueta “{{tag}}” que necesiten a alguien.",
        text: "No hay tareas que coincidan con “{{text}}” y que necesiten a alguien.",
        tagText:
          "No hay tareas con la etiqueta “{{tag}}” que coincidan con “{{text}}” y que necesiten a alguien.",
      },
      done: { plain: "Aún no hay tareas hechas.", narrowed: "No hay tareas hechas que coincidan." },
    },
    section: { overdue: "Vencidas", today: "Hoy", undated: "Sin fecha de vencimiento" },
    strip: {
      overdue: {
        lead: "Vencida",
        line: "Vencida: {{title}}",
        lineMore_one: "Vencida: {{title}} · +{{count}} más",
        lineMore_many: "Vencida: {{title}} · +{{count}} más",
        lineMore_other: "Vencida: {{title}} · +{{count}} más",
      },
      today: {
        lead: "Hoy",
        line: "Hoy: {{title}}",
        lineMore_one: "Hoy: {{title}} · +{{count}} más",
        lineMore_many: "Hoy: {{title}} · +{{count}} más",
        lineMore_other: "Hoy: {{title}} · +{{count}} más",
      },
      more_one: "+{{count}} más",
      more_many: "+{{count}} más",
      more_other: "+{{count}} más",
    },
    link: {
      chip: {
        all: "Todos",
        provider: "Profesionales",
        event: "Eventos",
        medication: "Medicamentos",
        note: "Notas",
      },
      past: "Anterior",
      stopped: "Suspendido",
      medication: "Medicamento",
      label: "Vincular con",
      types: "Tipo de vínculo",
      placeholder: "Vincula un profesional de salud, medicamento, nota o evento",
      start: "Escribe para buscar un profesional de salud, medicamento, nota o evento",
      preparing: "Preparando la búsqueda…",
      unavailable: "La búsqueda no está disponible en este dispositivo",
      noMatch: "Nada que vincular coincide",
    },
    row: {
      repeats: "Se repite",
      partOf: "Parte de <parent>{{title}}</parent>",
      progress_one: "{{done}} de {{count}} hecha",
      progress_many: "{{done}} de {{count}} hechas",
      progress_other: "{{done}} de {{count}} hechas",
    },
    tick: {
      done: "Marcar “{{title}}” como hecha",
      reopen: "Reabrir “{{title}}”",
      waiting_one: "“{{title}}”: {{done}} de {{count}} paso hecho",
      waiting_many: "“{{title}}”: {{done}} de {{count}} de pasos hechos",
      waiting_other: "“{{title}}”: {{done}} de {{count}} pasos hechos",
      progress: "{{done}} de {{total}}",
      parentReady: "¿Marcar también “{{title}}” como hecha?",
      markDone: "Marcar como hecha",
    },
    menu: {
      label: "Acciones para {{title}}",
      addSubtask: "Agregar paso",
      edit: "Editar",
      moveUp: "Mover arriba",
      moveDown: "Mover abajo",
      reopen: "Reabrir",
      delete: "Eliminar",
    },
    repeatDelete: {
      title: "¿Eliminar esta tarea que se repite?",
      message:
        "Omite esta y la próxima “{{title}}” llega en su día, o elimínala para que deje de repetirse. Sus notas se eliminan para todas las personas del grupo de cuidado.",
      skip: "Omitir esta",
      stop: "Eliminar y dejar de repetir",
    },
    quickAdd: {
      addTo: "Agregar un paso a {{title}}",
      close: "Dejar de agregar pasos a {{title}}",
      todo: { label: "Nueva tarea", placeholder: "Agrega una tarea", add: "Agregar tarea" },
      subtask: { label: "Nuevo paso", placeholder: "Agrega un paso", add: "Agregar paso" },
      adding: "Agregando…",
    },
    linked: { title: "Tareas", list: "Tareas pendientes", you: "tú", formerMember: "Exmiembro" },
    writeFailed: "No se pudo guardar. Inténtalo de nuevo.",
  },
} satisfies Translation<typeof todos>;
