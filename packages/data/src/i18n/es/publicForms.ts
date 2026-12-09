import type { publicForms } from "../en/publicForms";
import type { Translation } from "../namespace";

export default {
  ns: "publicForms",
  reviewed: false,
  text: {
    failure: {
      invalid: "Revisa los campos resaltados e inténtalo de nuevo.",
      tooMany: "Son demasiados intentos seguidos. Espera un minuto y vuelve a enviarlo.",
      offline: "No se pudo conectar con Caretook. Revisa tu conexión e inténtalo de nuevo.",
      failed: "Algo salió mal de nuestro lado. Inténtalo de nuevo en un momento.",
    },
    honeypot: "Deja esto vacío",
    contactLabel: "Escríbele al equipo de Caretook",
    topic: {
      question: "Una pregunta",
      help: "Ayuda con Caretook",
      privacy: "Privacidad o mis datos",
      other: "Otra cosa",
    },
    caringFor: {
      parent: "Mi mamá o mi papá",
      spouse: "Mi esposo, esposa o pareja",
      child: "Mi hijo o hija",
      sibling: "Mi hermano o hermana",
      friend: "Un amigo, amiga o vecino",
      other: "Otra persona",
    },
  },
} satisfies Translation<typeof publicForms>;
