import type { problemReport } from "../en/problemReport";
import type { Translation } from "../namespace";

export default {
  ns: "problemReport",
  reviewed: false,
  text: {
    refusedToast:
      "No se pudo enviar un informe de problemas. Lo que escribiste sigue en este dispositivo. Puedes escribirnos a {{email}}.",
    refusedOpen: "Abrirlo",
    question: "¿Qué pasó?",
    leaveOut: "No incluyas datos de salud, como afecciones o medicamentos, ni nombres de personas.",
    needsWords: "Primero cuéntanos qué pasó.",
    refusedBefore: "Este informe no se pudo enviar. Puedes enviarlo de nuevo o descartarlo.",
    discardTitle: "¿Descartar este informe?",
    discardMessage: "Lo que escribiste se borrará de este dispositivo.",
    mayEmail: "Pueden enviarme un correo electrónico para hablar de este problema",
    send: "Enviar",
    sending: "Enviando…",
    refused: "No pudimos recibir tu informe. Lo que escribiste sigue aquí. Puedes escribirnos a {{email}}.",
    unreachable:
      "Tu informe no se pudo enviar ni guardar en este dispositivo. Lo que escribiste sigue aquí: vuelve a intentarlo o escríbenos a {{email}}.",
    sent: "Gracias por avisarnos. Recibimos tu informe.",
    waiting:
      "Gracias. Tu informe está guardado en este dispositivo. Se enviará solo cuando vuelvas a tener conexión o la próxima vez que abras Caretook.",
    picture: {
      warning:
        "Una imagen puede mostrar información de salud de la persona a la que cuidas, y el equipo de Caretook la verá.",
      add: "Agregar una imagen",
      remove: "Quitar",
      alt: "La imagen que se enviará con tu informe",
      needsConnection:
        "Una imagen necesita conexión. Lo que escribas puede esperar hasta que vuelvas a tener conexión.",
      refused: {
        notAllowedType: "Aquí solo se puede agregar una foto o una captura de pantalla.",
        heicUnsupported: "Este teléfono no puede leer esa imagen. Tómala de nuevo como JPEG o elige otra.",
        tooLarge: "Esa imagen es demasiado grande. Elige una más pequeña.",
        unreadable: "No se pudo leer esa imagen. Inténtalo de nuevo o elige otra.",
      },
    },
    unreachablePicture:
      "Tu informe y la imagen no se pudieron enviar. Lo que escribiste sigue aquí: vuelve a intentarlo, o quita la imagen y envía solo las palabras. También puedes escribirnos a {{email}}.",
    details: {
      title: "Se envía con tu informe",
      appVersion: "Versión de la aplicación",
      screen: "Pantalla",
      browser: "Navegador",
      os: "Sistema",
      unknown: "Desconocido",
      online: "Con conexión",
      yes: "Sí",
      no: "No",
      sync: "Sincronización",
      syncWaiting_one: "{{state}}, {{count}} cambio en espera",
      syncWaiting_many: "{{state}}, {{count}} cambios en espera",
      syncWaiting_other: "{{state}}, {{count}} cambios en espera",
      state: {
        unknown: "Desconocida",
        offline: "Sin conexión",
        ok: "Funciona",
        failing: "Con fallas",
      },
      errorCodes: "Errores recientes",
      none: "Ninguno",
    },
  },
} satisfies Translation<typeof problemReport>;
