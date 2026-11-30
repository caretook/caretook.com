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
  },
} satisfies Translation<typeof groupSettings>;
