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
    haveHeading: "Ya tienes la app",
    open: "Abrir la app",
    body: "Dilo o tómale una foto, y Jot lo completa.",
    code: "Apunta aquí la cámara de tu teléfono",
    codeAlt: "Un código que abre la página de la app en la tienda de tu teléfono",
  },

  jot: {
    id: "jot-it",
    heading: "Queríamos una forma más fácil",
    body: [
      "Las pastillas de las 6 de la mañana. La presión que ibas a anotar. Otra vez “¿Cómo está mamá?”.",
      "Ya lo hemos vivido. Por eso creamos Jot para pedirte lo menos posible: dilo, toma una foto o agrega un PDF, y queda anotado para todas las personas que ayudan.",
    ],
    film: {
      stillAlt:
        "“So we made one.” (Así que creamos una). Debajo de las palabras, el botón redondo de Jot, sobre una casita en las montañas.",
      label: "Video: Queríamos una forma más fácil",
      play: "Ver el video",
      captions: "Español",
      share: { label: "Compartir", copied: "Enlace copiado", byHand: "Copia este enlace:" },
      sound: { on: "Activar el sonido", off: "Silenciar" },
      story: {
        heading: "Lee lo que muestra el video",
        body: [
          "El video es una historia dibujada de casi dos minutos, con música de piano y sin voces. Las palabras que aparecen en pantalla están en inglés; aquí las tienes en español.",
          "Todavía es de noche. “Nosotros también hemos cuidado a un familiar”. En su cocina, una mujer llena un pastillero para la semana. “Las pastillas de las 6 de la mañana”. Anota una presión, 128/76, en el reverso de un sobre. “Las notas en un sobre”. Mientras lava una taza, le llegan tres mensajes al teléfono: “¿Cómo está mamá?”, “¿Comió?”, “¿Qué dijo el médico?”. Después apoya los brazos en la mesa, junto a una pila alta de papeles. “Siempre estás haciendo tanto”.",
          "Sale el sol. “Queríamos una forma más fácil. Así que creamos una”. Aparece el botón redondo de Jot.",
          "“Dilo en voz alta”. Mientras camina con su mamá, le dice al teléfono: “Caminó hasta el buzón”, y lo guarda. “Anótalo con una foto”. Toma fotos de un monitor de presión, una lectura de oxígeno y un termómetro, y los números se llenan solos.",
          "“¿Prefieres usar un bolígrafo? Sigue usándolo”. Escribe 8:00 junto a “Medicinas de la mañana” en una hoja de Caretook, le toma una foto y queda guardado.",
          "“¿Y todo ese papeleo? También puedes anotarlo”. La foto de un frasco de pastillas se convierte en un medicamento con sus indicaciones. La foto de una lista de médicos se convierte en sus números de teléfono. “Arrastra tus PDF”. En una computadora, agrega los papeles del alta, las órdenes del médico y un informe de laboratorio, y Jot muestra lo que hay en cada uno.",
          "“Anótalo una sola vez”. Dos personas, una comiendo un sándwich en una camioneta estacionada y otra viajando en tren, ven la presión y la caminata en sus propios teléfonos. “Todos están al día”. Ella deja el teléfono boca abajo, y las dos toman café y leen una carta juntas.",
          "“Creamos Caretook para que pases menos tiempo llevando el control de los cuidados. Y más tiempo disfrutando los días buenos”. El video termina con el nombre de Caretook y “Care, taken.”",
        ],
      },
    },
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
        body: [
          "Dilo, escríbelo, toma una foto o agrega un PDF. Jot organiza los medicamentos, las citas, las mediciones y los resultados de laboratorio.",
        ],
        image: {
          name: "quick-entry",
          alt: "Jot con una línea escrita sobre caminar hasta el buzón con el andador y una presión arterial de 128/76, lista para guardarse como una nota. Debajo, cinco papeles que ya leyó, por revisar: un informe de laboratorio, una lista de medicamentos, una etiqueta de omeprazole, un PDF de papeles médicos y una página de contactos.",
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
