import type { connectPage } from "../en/connectPage";
import type { Translation } from "../namespace";

export default {
  ns: "connectPage",
  reviewed: false,
  text: {
    title: "Conectar un asistente",
    heading: "Conectar {{client}}",
    intro:
      "<client>{{client}}</client> quiere usar tu cuenta de Caretook. Cuando termines, te devuelve a <host>{{host}}</host>.",
    groups: "Grupos de cuidado",
    groupWithRecipient: "{{name}} ({{recipient}})",
    scopeLabel: "El asistente puede",
    scope: {
      read: "Solo lectura",
      readWrite: "Lectura y agregar registros",
      readOnlyByOwner: "Solo lectura, por decisión del propietario del grupo",
    },
    readOnly: {
      viewer: "Como observador en este grupo, solo puedes conectar para lectura.",
      asked: "Este asistente pidió solo leer.",
    },
    connect: "Conectar",
    connecting: "Conectando…",
    invalid: {
      title: "Este enlace venció",
      message: "Vuelve a empezar la conexión desde tu asistente. La solicitud es válida durante 10 minutos.",
    },
    none: {
      notice:
        "Ninguno de tus grupos de cuidado permite asistentes todavía. Pide al propietario de un grupo que active Asistentes en la configuración del grupo y luego vuelve a conectar.",
      owner: "Tienes el rol de propietario: <turnOn>activa Asistentes</turnOn> y luego vuelve a conectar.",
    },
    ask: {
      button: "Pedir a los propietarios que lo activen",
      asking: "Pidiendo…",
      asked: "Lo pediste el {{date}}",
      note: "Los propietarios recibieron un correo. Puedes volver a pedirlo después de una semana.",
      offline: "Se necesita conexión para pedírselo a los propietarios.",
      failed: "No se pudo pedir a los propietarios. Vuelve a intentarlo en un momento.",
    },
    success: {
      title: "Conexión lista con {{group}}",
      tryAsking: "Prueba pedirle a {{client}}:",
      examples: {
        catchUp: "Ponme al día con lo de hoy.",
        dosesDue: "¿Qué dosis faltan por dar hoy?",
        comingUp: "¿Qué viene esta semana?",
      },
      returning: "Volviendo a {{client}}…",
      returningIn_one: "Te llevamos de vuelta a {{client}} en {{count}} segundo.",
      returningIn_many: "Te llevamos de vuelta a {{client}} en {{count}} segundos.",
      returningIn_other: "Te llevamos de vuelta a {{client}} en {{count}} segundos.",
      return: "Volver a {{client}}",
    },
  },
} satisfies Translation<typeof connectPage>;
