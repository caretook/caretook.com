import type { Translated } from "../sections/types";
import type { content } from "./content";

/**
 * The contact page in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. The form's
 * labels and thanks are here, its messages are `publicForms`'.
 */
export const contentEs = {
  meta: {
    title: "Contacto",
    description:
      "¿Tienes preguntas sobre Caretook, necesitas ayuda o quieres consultar sobre tu privacidad? Escribe al equipo y te responderemos por correo.",
  },
  heading: "Escríbenos",
  lead: "¿Preguntas, ideas o algo que no funciona? Escríbenos y una persona te responderá por correo.",
  form: {
    name: { label: "Tu nombre" },
    email: { label: "Tu correo electrónico", hint: "Responderemos a esta dirección." },
    topic: { label: "¿Sobre qué es?", none: "Elige una opción" },
    message: {
      label: "Mensaje",
      hint: "Por favor, no incluyas datos de salud de la persona a tu cuidado.",
    },
    submit: "Enviar mensaje",
    sending: "Enviando…",
    thanks: {
      heading: "Gracias, tu mensaje va en camino.",
      body: "Leemos todos los mensajes y solemos responder en unos pocos días.",
    },
  },
  notes: [
    {
      heading: "Sobre tu privacidad o tus datos",
      body: 'Elige "Privacidad o mis datos" para preguntar qué información tenemos sobre ti, o para pedir que se corrija o se elimine. Esos mensajes nos llegan marcados, y los respondemos primero.',
    },
    {
      heading: "¿Ya usas Caretook?",
      body: "Inicia sesión y dinos de qué grupo de cuidado hablas, pero nunca envíes contraseñas ni códigos. Nunca te los pediremos.",
      help: { text: "¿Quieres ver cómo funciona algo?", link: "Visita el sitio de ayuda (en inglés)" },
    },
  ],
} satisfies Translated<typeof content>;
