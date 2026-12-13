import { BRAND } from "../../../components/brand/name";

import type { Translated } from "../sections/types";
import type { HomeContent } from "./content";
import { MARKETING_LINKS, waitlistPath } from "../site/pages";
import { HOME_PRICE_PROMISE_ES, PRICE_HEADLINE_ES } from "../site/price";

/**
 * Home in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. The brand's
 * name and tagline stay as `BRAND` has them; Jot is never translated. The
 * waitlist form's labels and thanks are here, its messages are `publicForms`'.
 */
export const homeContentEs = {
  meta: {
    title: `${BRAND.name}: ${BRAND.tagline}`,
    description:
      "Caretook, el diario de cuidado compartido y gratuito: notas diarias, síntomas, signos vitales, medicamentos y visitas de un ser querido, en un lugar. En cualquier teléfono, incluso sin conexión.",
  },

  hero: {
    lockup: {
      descriptor: "Un diario de cuidado familiar, hecho por quienes ya lo han vivido.",
      link: ["hecho por", "quienes ya lo han vivido"],
    },
    lead: "Cómo durmió, qué dijo el médico, qué medicamento cambió: anótalo una vez y todas las personas que ayudan pueden verlo. Nadie tiene que contar la historia tres veces.",
    primary: { label: "Únete a la lista de espera", href: waitlistPath("es") },
    secondary: { label: "¿Tienes un código de acceso?", href: MARKETING_LINKS.join },
  },

  helps: {
    id: "what-it-helps-with",
    heading: "En qué te ayuda Caretook",
    intro: "Todo aquello sobre lo que las familias terminan mandándose mensajes, en un solo lugar tranquilo.",
    items: [
      {
        icon: "timeline",
        title: "Una sola cronología compartida",
        body: "Anota lo que pasó hoy: un síntoma, una medición o una visita, en unos pocos toques. Toda la familia ve la misma cronología, en orden.",
      },
      // Differs from the English on purpose: outside English, Jot saves one plain note (`jotMode`).
      {
        icon: "quickEntry",
        title: "Solo anótalo",
        body: "En un día difícil, una sola línea basta. Escríbela o dila, y Caretook la guarda como una nota. Si usas la app en inglés, “walked to the mailbox, bp 128/76” se guarda como una nota y una medición.",
      },
      {
        icon: "notes",
        title: "Notas escritas en conjunto",
        body: "Toma notas en una visita mientras tu hermano agrega lo que escuchó por teléfono. Los dos ven la nota mientras se escribe.",
      },
      {
        icon: "medications",
        title: "Medicamentos y dosis",
        body: "Una lista de lo que toma, un horario para hoy y un toque para registrar una dosis como dada, omitida o rechazada.",
      },
      {
        icon: "planner",
        title: "Un planificador compartido",
        body: "Citas y tareas, cada una con el nombre de quien se encarga. Cualquiera puede tomar una que siga abierta con “Yo me encargo”, así que la próxima vez que alguien pregunte “¿En qué puedo ayudar?”, la respuesta ya estará ahí.",
      },
      {
        icon: "print",
        title: "Y también en papel",
        body: "Imprime una libreta de cuidado con una hoja semanal de dosis para quien prefiere un bolígrafo. Si conectas Claude o ChatGPT, una foto de la hoja ya marcada registra esa información.",
      },
    ],
  },

  tour: {
    id: "see-it",
    heading: "Conoce Caretook",
    all: "Ver todas las funciones",
    views: [
      {
        id: "timeline",
        label: "Cronología",
        body: ["Mira cómo fue el día, desde la presión de la mañana hasta la última visita."],
        image: {
          name: "timeline-rows",
          alt: "La cronología de Grandma Edie: la tarjeta de Hoy con su última presión arterial, el próximo evento, los medicamentos de la noche y una tarea vencida, y después los registros de hoy.",
        },
      },
      {
        id: "medications",
        label: "Medicamentos",
        body: ["Consulta las dosis pendientes y marca cada una como dada, omitida o rechazada."],
        image: {
          name: "medications",
          alt: "El horario de medicamentos de hoy de Grandma Edie: los horarios de Mañana y Noche, cada uno con un botón de Todo dado, unas gotas para los ojos a la hora de dormir y acetaminofén según necesidad.",
        },
      },
      {
        id: "planner",
        label: "Planificador",
        body: ["Organiza citas y tareas en un solo lugar y mira quién se encarga de cada una."],
        image: {
          name: "planner",
          alt: "La lista de próximos eventos del Planificador: las tareas de hoy y de mañana junto con un evento semanal de un grupo de caminata en el centro para personas mayores.",
        },
      },
      {
        id: "jot",
        label: "Jot",
        body: ["Escribe o di una frase y Jot la guarda como una nota."],
        image: {
          name: "quick-entry",
          alt: "Jot con una línea escrita, leída como dos registros para guardar: una nota sobre caminar hasta el buzón con el andador y una medición de presión arterial de 128/76.",
        },
      },
    ],
  },

  steps: {
    id: "how-it-works",
    heading: "Cómo funciona",
    items: [
      {
        title: "Crea un grupo de cuidado",
        body: "Un espacio compartido para la persona a quien cuidas.",
      },
      {
        title: "Invita a tu familia",
        body: "Agrega solo a las personas con quienes tu ser querido acepta compartir, como ayudantes u observadores.",
      },
      {
        title: "Registra desde un teléfono, o en papel",
        body: "Agrega una nota, una medición o una dosis en segundos, incluso sin señal: se sincroniza cuando vuelves a tener conexión. O imprime la libreta de cuidado y marca las dosis a mano.",
      },
    ],
  },

  promise: {
    id: "privacy-promise",
    heading: "Nuestra promesa de privacidad",
    lead: "La información de salud de tu familia le pertenece a tu familia.",
    items: [
      { icon: "noAds", title: "Sin anuncios", body: "Nunca mostramos anuncios, y nunca lo haremos." },
      {
        icon: "notSold",
        title: "Nunca se vende",
        body: "No vendemos ni alquilamos tu información a nadie.",
      },
      {
        icon: "noTrackers",
        title: "Sin rastreadores",
        body: "Ninguna herramienta de publicidad o analítica puede ver tus datos de cuidado.",
      },
      {
        icon: "noAiTraining",
        title: "No se usa para entrenar IA",
        body: "Caretook no usa IA con tu información ni entrena IA con ella. Si conectas tu propio asistente, lo que lee va a la empresa que elegiste, bajo sus términos.",
      },
      {
        icon: "delete",
        title: "Tuyo para eliminar",
        body: "Elimina tu cuenta cuando quieras, sin pedírselo a nadie. Lo que agregaste a un grupo de cuidado compartido se queda con el grupo.",
      },
    ],
  },

  price: {
    id: "free-for-families",
    heading: PRICE_HEADLINE_ES,
    body: HOME_PRICE_PROMISE_ES,
    actions: [],
  },

  waitlist: {
    id: "waitlist",
    heading: "Ayúdanos a mejorar Caretook",
    body: "Prueba Caretook con tu familia y cuéntanos qué podemos mejorar. Te avisaremos cuando haya lugar para tu familia. No te enviaremos nada más.",
    close: "Cerrar",
    form: {
      email: { label: "Correo electrónico" },
      optional: "Opcional",
      firstName: { label: "Nombre" },
      caringFor: { label: "¿A quién cuidas?", none: "Elige una opción" },
      heardFrom: { label: "¿Cómo conociste Caretook?" },
      submit: "Únete a la lista de espera",
      sending: "Enviando…",
      thanks: {
        heading: "Gracias, ya estás en la lista.",
        body: "Te escribiremos cuando haya lugar para tu familia. Si ya te habías registrado, actualizamos tus datos.",
      },
    },
  },
} satisfies Translated<HomeContent>;
