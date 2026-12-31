import { BRAND } from "../../../components/brand/name";

import { layoutContentEs } from "../layout/content.es";
import type { Translated } from "../sections/types";
import type { HomeContent } from "./content";
import { MARKETING_LINKS, waitlistPath } from "../site/pages";
import { HOME_PRICE_PROMISE_ES, PRICE_HEADLINE_ES, PRICE_LINE_ES } from "../site/price";

/**
 * Home in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. The brand's
 * name and tagline stay as `BRAND` has them; Jot is never translated. The
 * waitlist form's labels and thanks are here, its messages are `publicForms`'.
 */
export const homeContentEs = {
  meta: {
    title: `${BRAND.name}: ${BRAND.tagline} Un diario para quienes cuidan`,
    description:
      "Caretook, el diario de cuidado compartido y gratuito: notas diarias, síntomas, signos vitales, medicamentos y citas de un ser querido, en un lugar. En cualquier teléfono, incluso sin conexión.",
    share: {
      title: "Anótalo una vez y todas las personas que ayudan pueden verlo.",
      description:
        "Un lugar compartido y gratuito para las notas diarias, síntomas, signos vitales, medicamentos y citas de un ser querido. En cualquier teléfono, incluso sin conexión.",
    },
  },

  hero: {
    lockup: {
      descriptor: "Un diario de cuidado familiar, hecho por quienes ya lo han vivido.",
      link: ["hecho por", "quienes ya lo han vivido"],
    },
    lead: "Cómo durmió, qué dijo el médico, qué medicamento cambió: anótalo una vez y todas las personas que ayudan pueden verlo. Nadie tiene que volver a contar la historia.",
    note: PRICE_LINE_ES,
    primary: { label: "Pide unirte", href: waitlistPath("es") },
    secondary: { label: layoutContentEs.header.demo, href: MARKETING_LINKS.demo },
    tertiary: { label: "¿Tienes un código de acceso?", href: MARKETING_LINKS.join },
  },

  app: {
    id: "get-the-app",
    heading: "Descarga la app",
    body: "Para iPhone y Android.",
    code: "Apunta aquí la cámara de tu teléfono",
    codeAlt: "Un código que abre la página de la app en la tienda de tu teléfono",
    badges: { ios: "Descárgalo en el App Store", android: "Descargar en Google Play" },
  },

  jot: {
    id: "jot-it",
    heading: "Queríamos una forma más fácil",
    body: [
      "Las pastillas de las 6 de la mañana. La presión que ibas a anotar. Otra vez “¿Cómo está mamá?”.",
      "Ya lo hemos vivido. Por eso creamos Jot para pedirte lo menos posible: dilo, toma una foto o agrega un PDF, y queda anotado para todas las personas que ayudan.",
    ],
    imageAlt:
      "“So we made one.” (Así que creamos una). Debajo de las palabras, el botón redondo de Jot, sobre una casita en las montañas.",
  },

  tour: {
    id: "see-it",
    heading: "Conoce Caretook",
    all: "Ver todas las funciones",
    views: [
      {
        id: "timeline",
        label: "Cronología",
        body: ["Mira cómo fue cada día, desde la presión de la mañana hasta la última cita."],
        image: {
          name: "timeline-rows",
          alt: "La cronología de Grandma Edie: una línea de hoy con una tarea vencida, su última presión arterial y un evento, y después los registros de hoy.",
        },
      },
      {
        id: "planner",
        label: "Planificador",
        body: ["Organiza citas y tareas en un solo lugar, para que todos sepan quién hace qué."],
        image: {
          name: "planner",
          alt: "La lista de próximos del Planificador, con tareas y eventos juntos: recoger víveres, fisioterapia y una cena en casa de la tía June hoy, y mañana una llamada a la farmacia y un control de cardiología, cada uno con quién se encarga.",
        },
      },
      {
        id: "jot",
        label: "Jot",
        body: ["Dilo como lo escribirías en un mensaje. Jot lo guarda como una nota."],
        image: {
          name: "quick-entry",
          alt: "Jot con una línea escrita sobre caminar hasta el buzón con el andador y una presión arterial de 128/76, lista para guardarse como una nota.",
        },
      },
      {
        id: "medications",
        label: "Medicamentos",
        body: ["Ten claro qué toma y por qué, qué dosis sigue y quién dio la última."],
        image: {
          name: "medications",
          alt: "El horario de medicamentos de hoy de Grandma Edie: la ronda de la mañana ya dada, con quién la dio, la de la noche a continuación con un botón de Todo dado, unas gotas para los ojos a la hora de dormir y acetaminofén según necesidad.",
        },
      },
      {
        id: "providers",
        label: "Contactos",
        body: [
          "Médicos, farmacias y ayudantes en una sola lista, con un botón para llamar, cómo llegar y tus notas.",
        ],
        image: {
          name: "providers",
          alt: "Los contactos de Grandma Edie: su farmacia, sus médicos, su casa y las personas que ayudan, de la A a la Z, casi todos con un botón para llamar.",
        },
      },
    ],
  },

  story: { link: "Nuestra historia" },

  promise: {
    id: "privacy-promise",
    heading: "Nuestra promesa de privacidad",
    body: "El diario de cuidado es de tu familia, no nuestro. Descarga una copia o bórralo cuando quieras. Sin anuncios ni rastreadores. Nunca vendemos tu información ni usamos tus notas de cuidado para entrenar IA.",
    policy: "Lee nuestra política de privacidad",
  },

  price: {
    id: "free-for-families",
    heading: PRICE_HEADLINE_ES,
    body: HOME_PRICE_PROMISE_ES,
  },

  demoStart: {
    title: "Prueba la demostración de Caretook",
    intro:
      "Una demostración privada con familias inventadas, solo para ti. Escribe tu correo electrónico y te enviaremos un enlace para abrirla.",
    warning:
      "Por favor, no escribas información de salud real: cuenta con que todo aquí se borre cada pocos días.",
    email: "Correo electrónico",
    joinWaitlist:
      "Pedir unirme a Caretook: revisamos cada solicitud y te escribimos cuando tu familia pueda empezar. Si no, SOLO recibirás el enlace a la demostración.",
    submit: "Envíame un enlace",
    sending: "Enviando…",
    sentHeading: "Revisa tu bandeja de entrada",
    ended:
      "Tu sesión está cerrada. Es posible que la demostración se haya borrado o que tu sesión haya terminado. Escribe tu correo electrónico para abrirla de nuevo.",
    sent: (address: string) =>
      `Enviamos un enlace a ${address}. Ábrelo para empezar tu demostración. Si no llega, revisa tu carpeta de spam.`,
  },

  waitlist: {
    id: "waitlist",
    heading: "Ayúdanos a mejorar Caretook",
    body: "Prueba Caretook con tu familia y cuéntanos qué podemos mejorar. Revisamos cada solicitud y te escribiremos cuando tu familia pueda empezar. No te enviaremos nada más.",
    close: "Cerrar",
    form: {
      email: { label: "Correo electrónico" },
      optional: "Opcional",
      firstName: { label: "Nombre" },
      caringFor: { label: "¿A quién cuidas?", none: "Elige una opción" },
      heardFrom: { label: "¿Cómo conociste Caretook?" },
      submit: "Pide unirte",
      sending: "Enviando…",
      thanks: {
        heading: "Gracias, recibimos tu solicitud.",
        body: "Revisamos cada solicitud y te escribiremos cuando tu familia pueda empezar. Si ya te habías registrado, actualizamos tus datos.",
      },
    },
  },
} satisfies Translated<HomeContent>;
