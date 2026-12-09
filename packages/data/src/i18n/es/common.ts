import type { common } from "../en/common";
import type { Translation } from "../namespace";

// The same regions as en/common.ts.
export default {
  ns: "common",
  reviewed: false,
  text: {
    // Shared by every area.
    language: {
      label: "Idioma",
      failed: "No pudimos cargar ese idioma. Revisa tu conexión y vuelve a intentarlo.",
    },
    kit: {
      cancel: "Cancelar",
      chooseDate: "Elegir una fecha",
      clearFilter: "{{label}}: quitar este filtro",
      clearFilters: "Quitar filtros",
      close: "Cerrar",
      discard: "Descartar",
      discardMessage: "Lo que cambiaste aquí no se guardará.",
      discardTitle: "¿Descartar los cambios?",
      dismiss: "Cerrar el aviso",
      filter: "Filtrar",
      filtersOn: "Filtros activos",
      filterOn: "Filtrar, {{count}} en uso",
      goBack: "Volver",
      hourOf: "{{label}}: hora",
      keepEditing: "Seguir editando",
      minuteOf: "{{label}}: minutos",
      nextMonth: "Mes siguiente",
      noMatches: "Sin resultados",
      noTime: "Sin hora",
      previousMonth: "Mes anterior",
      remove: "Quitar {{label}}",
      slow: "Esto está tardando.",
      typeToSearch: "Escribe para buscar",
      undo: "Deshacer",
      via: "mediante {{name}}",
      filterSheet: {
        any: "Cualquiera",
        clearAll: "Quitar todo",
        from: "Desde",
        keepOpen: "Mantener las secciones abiertas",
        keepOpenHelp: "Mostrar todas las secciones desplegadas al abrir.",
        show_one: "Mostrar {{count}} registro",
        show_many: "Mostrar {{count}} registros",
        show_other: "Mostrar {{count}} registros",
        showNone: "Ningún registro coincide",
        to: "Hasta",
      },
      activeFilters: {
        cleared: "Filtros quitados",
        people: "{{section}}: {{names}}",
        removed: "Filtro quitado: {{label}}",
        since: "Desde el {{day}}",
        until: "Hasta el {{day}}",
        result_one: "{{count}} registro",
        result_many: "{{count}} registros",
        result_other: "{{count}} registros",
      },
    },
    actions: {
      delete: "Eliminar",
      done: "Listo",
      edit: "Editar",
      loading: "Cargando…",
      save: "Guardar",
      saving: "Guardando…",
    },
    time: {
      today: "Hoy",
      yesterday: "Ayer",
      tomorrow: "Mañana",
      justNow: "hace un momento",
      inPlace: "{{time}} en {{place}}",
      and: "{{first}} y {{last}}",
    },
    errors: {
      generic: "Algo salió mal",
      forbidden: "No tienes permiso para hacer eso.",
      signedOut: "Tu sesión terminó. Inicia sesión de nuevo.",
    },
    // App frame and care groups.
    errorPage: {
      title: "Error",
      notFoundTitle: "404",
      notFound: "No encontramos esta página.",
      unexpected: "Ocurrió un error inesperado.",
    },
    // Timeline.
    // Medications.
    // Planner side.
    // The rest of the app.
  },
} satisfies Translation<typeof common>;
