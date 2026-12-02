import type { groupSettings } from "../en/groupSettings";
import type { Translation } from "../namespace";

export default {
  ns: "groupSettings",
  reviewed: false,
  text: {
    calendar: {
      offline:
        "Se necesita conexión para cargar esta configuración. Los cambios que hagas sin conexión esperan aquí hasta que la página se cargue otra vez con conexión y tu sesión iniciada.",
    },
    roles: {
      title: "Roles",
      section: "Configuración del grupo",
      about: "Lo que las personas pueden hacer en un evento.",
      list: "Roles",
      builtIn: "Predefinido",
      addedBy: "Agregado por {{name}}",
      addedByMember: "Agregado por un miembro",
      hidden: "Oculto",
      used_one: "usado {{count}} vez",
      used_many: "usado {{count}} de veces",
      used_other: "usado {{count}} veces",
      hide: "Ocultar {{name}}",
      show: "Mostrar {{name}}",
      rename: "Cambiar el nombre de {{name}}",
      hiddenToast: "Oculto: {{name}}",
      renameTitle: "Cambiar el nombre del rol",
      save: "Guardar",
      builtInName: "Ese es el nombre de un rol predefinido.",
    },
    recent: {
      title: "Acciones recientes",
      section: "Configuración del grupo",
      about: "Lo que hiciste en este dispositivo en los últimos 30 minutos. Puedes deshacer cada acción.",
      list: "Acciones recientes",
      empty:
        "No hay nada que deshacer aquí. Solo se muestra lo que hiciste en este dispositivo en los últimos 30 minutos.",
      justNow: "Ahora mismo",
      minutesAgo: "Hace {{minutes}} min",
      undoNamed: "Deshacer: {{action}}",
    },
  },
} satisfies Translation<typeof groupSettings>;
