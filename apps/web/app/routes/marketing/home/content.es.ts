import { BRAND } from "../../../components/brand/name";

import type { Translated } from "../sections/types";
import type { HomeContent } from "./content";
import { MARKETING_LINKS, waitlistPath } from "../site/pages";
import { PRICE_HEADLINE_ES, PRICE_PROMISE_ES } from "../site/price";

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
      "Caretook, el diario de cuidado compartido y gratuito: un lugar para llevar el registro del cuidado de un ser querido, con notas diarias, síntomas y signos vitales, medicamentos y visitas. En cualquier teléfono, incluso sin conexión.",
  },

  hero: {
    eyebrow: PRICE_HEADLINE_ES,
    lockup: {
      descriptor: "Un diario de cuidado compartido, hecho por quienes han cuidado antes.",
    },
    lead: "Con señal o sin ella, quienes cuidan pueden agregar las notas de hoy, los medicamentos, las visitas y los teléfonos de los médicos, y le llega a todo el grupo de cuidado.",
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
      {
        icon: "quickEntry",
        title: "Solo anótalo",
        body: 'Registra en pocas palabras, escritas o dichas con el dictado que ya trae tu teléfono. Anota "bp 130/85, gave metformin, pain 4 left knee" y Caretook lo separa en una medición, una dosis y un síntoma para que los revises y los guardes.',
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
        body: "Eventos y tareas en un solo planificador, con quién hace qué. Míralos en tu propio calendario, con un correo de recordatorio si quieres.",
      },
      {
        icon: "print",
        title: "Y también en papel",
        body: "Imprime una libreta de cuidado para quien prefiere un bolígrafo: medicamentos, una hoja semanal de dosis, contactos y tareas. Conecta tu propio asistente de IA, y la foto de la hoja ya marcada registra esas dosis por ti.",
      },
    ],
  },

  gallery: {
    id: "see-it",
    heading: "Míralo en un teléfono",
    shots: [
      {
        name: "timeline-rows",
        alt: "La cronología de Grandma Edie: la tarjeta de Hoy con su última presión arterial, el próximo evento, los medicamentos de la noche y una tarea vencida, y después los registros de hoy.",
        caption: "La cronología compartida",
      },
      {
        name: "note-full",
        alt: "Una nota titulada Phone call with Maria about today, abierta en su propia página, con su mañana escrita: cuándo se levantó, cómo durmió, el desayuno y sus pastillas.",
        caption: "Una nota escrita en conjunto",
      },
      {
        name: "quick-entry",
        alt: "Jot con una línea escrita, leída como dos registros para guardar: una nota sobre caminar hasta el buzón con el andador y una medición de presión arterial de 128/76.",
        caption: "Anótalo con Jot",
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
    lead: "La información de salud de tu familia le pertenece a tu familia. La persona que recibe el cuidado va primero.",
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
        body: "Caretook no usa IA con tu información hoy. Si conectas tu propio asistente (Claude o ChatGPT), lo que lee va al proveedor de IA que elegiste. Si agregamos funciones de IA, sus proveedores no conservarán tus datos ni entrenarán con ellos.",
      },
      {
        icon: "delete",
        title: "Tuyo para eliminar",
        body: "Elimina tu cuenta y lo que está vinculado a ella directamente, cuando quieras, en Configuración. Los registros que agregaste a un grupo de cuidado compartido se quedan con el grupo.",
      },
    ],
  },

  price: {
    id: "free-for-families",
    heading: PRICE_HEADLINE_ES,
    body: PRICE_PROMISE_ES,
    actions: [],
  },

  waitlist: {
    id: "waitlist",
    heading: "Únete a la lista de espera",
    body: "Estamos dejando entrar a unas pocas familias a la vez. Deja tu correo y te avisaremos cuando haya lugar para la tuya. No te enviaremos nada más.",
    form: {
      email: { label: "Correo electrónico" },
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
    actions: [{ label: "¿Tienes un código de acceso?", href: MARKETING_LINKS.join }],
  },
} satisfies Translated<HomeContent>;
