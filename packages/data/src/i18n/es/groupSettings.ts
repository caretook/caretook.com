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
