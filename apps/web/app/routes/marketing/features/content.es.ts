import type { Translated } from "../sections/types";
import type { FeaturesContent } from "./content";

import { waitlistPath, MARKETING_LINKS } from "../site/pages";

/**
 * Features in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. Jot is never
 * translated. The pictures show the English app: alt text says what each shows.
 */
export const contentEs = {
  meta: {
    title: "Funciones",
    description:
      "Qué incluye Caretook, el diario de cuidado compartido y gratuito: cronología, registros en segundos, modo fácil, libreta de cuidado para imprimir, notas en conjunto, medicamentos, tareas y más.",
  },

  intro: {
    heading: "Todo lo que tu familia necesita para llevar el registro, en un solo lugar",
    lead: "Un solo lugar compartido para lo que pasó hoy, lo que toma y lo que viene, para que todas las personas que ayudan trabajen con los mismos datos.",
  },

  groups: [
    {
      id: "the-day",
      heading: "El día a día",
      sections: [
        {
          id: "timeline",
          icon: "timeline",
          heading: "Una sola cronología compartida",
          paragraphs: [
            "Todo lo de su día en un solo lugar, con lo más reciente primero, y con quién lo agregó y cuándo. Nadie tiene que preguntar qué pasó mientras estaba en el trabajo.",
          ],
          image: {
            name: "timeline-rows",
            alt: "La cronología de Grandma Edie en un teléfono: la tarjeta de Hoy con su última presión arterial, el próximo evento, los medicamentos de la noche y una tarea vencida, y después los registros de hoy: una nota del almuerzo, dolor de rodilla, fisioterapia y una medición de presión arterial.",
          },
        },
        {
          id: "quick-entry",
          icon: "quickEntry",
          // Differs from the English on purpose: outside English, Jot saves one plain note (`jotMode`).
          heading: "Anótalo con Jot, escrito o hablado",
          paragraphs: [
            "En un día difícil, una sola línea basta. Escríbela o dila como la mandarías en un mensaje, y Caretook la guarda como una nota. Si usas la app en inglés, la convierte en los registros que corresponden, para que los revises y los guardes. Funciona en tu teléfono, así que nada de lo que anotas se envía a un servicio de IA.",
          ],
          image: {
            name: "quick-entry",
            alt: "Jot abierto en un teléfono con una línea escrita, leída como dos registros para guardar: una nota sobre caminar hasta el buzón con el andador y una medición de presión arterial de 128/76.",
          },
        },
        {
          id: "symptoms",
          icon: "symptoms",
          heading: "Síntomas, de 0 a 10",
          paragraphs: [
            "Registra dolor, náuseas o confusión con su intensidad, de 0 a 10. Cuando el médico pregunte si va empeorando, tendrás fechas y números en vez de una suposición.",
          ],
          image: {
            name: "symptoms",
            alt: "La cronología de Grandma Edie en un teléfono, filtrada por síntomas: dolor de rodilla con intensidad 4 de 10 hoy, mareo con 2, fatiga y un dolor de rodilla anterior con 6, cada uno en su día.",
          },
        },
        {
          id: "vitals",
          icon: "vitals",
          heading: "Signos vitales de un vistazo",
          paragraphs: [
            "Lo último de presión arterial, glucosa, peso y otras mediciones está al inicio de la cronología, para que puedas responder “¿cómo han estado los números?” sin adivinar. Si un número parece raro, Caretook te pide que lo revises.",
          ],
          image: {
            name: "vitals",
            alt: "Todos los signos vitales más recientes abiertos sobre la cronología: presión arterial, frecuencia cardíaca, oxígeno, temperatura, evacuación intestinal, orina, sueño, peso, glucosa y frecuencia respiratoria, cada uno con cuánto tiempo hace que se tomó.",
          },
        },
        {
          id: "care-periods",
          icon: "carePeriods",
          heading: "Casa, hospital, rehabilitación: dónde está ahora",
          paragraphs: [
            "Registra cada cambio de lugar y la cronología cuenta los días. Cuando alguien pregunte cuánto duró la última hospitalización, tendrás la respuesta.",
          ],
          image: {
            name: "care-periods",
            alt: "Dónde ha estado el cuidado de Grandma Edie: en casa ahora, en el día 15, después de una breve hospitalización programada por la rodilla y cinco días en rehabilitación.",
          },
        },
      ],
    },
    {
      id: "meds",
      heading: "Medicamentos",
      sections: [
        {
          id: "medications",
          icon: "medications",
          heading: "Medicamentos y dosis",
          paragraphs: [
            "Una sola lista de medicamentos que comparte toda la familia, para que la que entregas en urgencias coincida con la de casa. El horario de hoy muestra lo que toca y lo que está atrasado, y registrar una dosis toma un toque.",
            "Caretook te avisa cuando el nombre de un medicamento coincide con una alergia registrada, y te pregunta antes de que un medicamento según necesidad pase el máximo diario que definiste.",
          ],
          image: {
            name: "medications",
            alt: "El horario de medicamentos de hoy de Grandma Edie: los horarios de Mañana y Noche, cada uno con un botón de Todo dado, unas gotas para los ojos a la hora de dormir y acetaminofén según necesidad.",
          },
        },
      ],
    },
    {
      id: "planning",
      heading: "Visitas y planes",
      sections: [
        {
          id: "notes-together",
          icon: "notes",
          alsoAt: ["live-now"],
          heading: "Notas, escritas en conjunto",
          paragraphs: [
            "Toma notas en la cita mientras tu hermana agrega lo que escuchó por teléfono. Las dos personas ven aparecer las palabras, y la visita queda en una sola nota en vez de tres chats.",
          ],
          image: {
            name: "live-note",
            alt: "Un evento titulado Family lunch at the lake, abierto en un teléfono: hoy a las 4:30 p. m. en la casa del lago, con los planes del día y, arriba, las iniciales de la otra persona que lo está escribiendo.",
          },
        },
        {
          id: "planner",
          icon: "planner",
          alsoAt: ["calendars"],
          heading: "Un planificador compartido",
          paragraphs: [
            "Citas y tareas por día, en el calendario que ya usas. Antes de una visita, Caretook reúne lo que cambió desde la última con ese profesional de salud: medicamentos, mediciones y síntomas.",
          ],
          image: {
            name: "planner",
            alt: "La lista de próximos eventos del Planificador: las tareas de hoy y de mañana junto con un evento semanal de un grupo de caminata en el centro para personas mayores.",
          },
        },
        {
          id: "todos",
          icon: "todos",
          heading: "Lo que hay que hacer, y quién se encarga",
          paragraphs: [
            "Llamar a la farmacia, pedir la cita de seguimiento, recoger la receta. Ponle a una tarea el nombre de quien se encarga, o déjala abierta para que alguien la tome con “Yo me encargo”. Las citas funcionan igual, con roles abiertos, como quién maneja. Cuando alguien pregunte en qué puede ayudar, dile que mire lo que hay que hacer.",
          ],
          image: {
            name: "todos",
            alt: "La lista de tareas compartida por día: comprar víveres y recoger el andador hoy, llamar a la farmacia mañana, cada una con la persona a quien está asignada.",
          },
        },
        {
          id: "providers",
          icon: "providers",
          heading: "Profesionales de salud y contactos",
          paragraphs: [
            "Todos los médicos, farmacias y consultorios en un solo directorio que comparte la familia, para que nadie tenga que buscar un número de teléfono en medio de un día difícil.",
          ],
          image: {
            name: "providers",
            alt: "El directorio de profesionales de salud de Grandma Edie: su farmacia, médicos, consultorio de medicina familiar, auxiliar de salud en casa y hospital, cada uno con un botón para llamar.",
          },
        },
      ],
    },
    {
      id: "helpers",
      heading: "Quienes ayudan",
      sections: [
        {
          id: "sharing",
          icon: "invite",
          heading: "La familia, con el acceso adecuado",
          paragraphs: [
            "Invita solo a las personas con quienes tu ser querido acepta compartir. Algunas agregan y editan; un familiar que solo quiere estar al tanto puede seguirlo todo sin cambiar nada.",
          ],
          image: {
            name: "members",
            alt: "La cronología de Grandma Edie como la ve un familiar con rol de observador en vista fácil: el próximo evento y los registros de hoy, sin nada que agregar ni cambiar.",
          },
        },
        {
          id: "easy-mode",
          icon: "easyMode",
          heading: "Un modo fácil, para quien no se lleva bien con las apps",
          paragraphs: [
            "Una pantalla más sencilla: lo que toca ahora, sus propias tareas y cuatro botones grandes. Dale a un familiar un rol de vista fácil y Caretook siempre se le abrirá así.",
          ],
          image: {
            name: "easy-mode",
            alt: "La cronología en modo fácil: el próximo evento, botones grandes para sus medicamentos, el sueño, una nota sobre su día y la evacuación intestinal, un cuadro para anotar lo que pasó y después los registros de hoy.",
          },
        },
        {
          id: "booklet",
          icon: "print",
          heading: "Una libreta de cuidado, para quien prefiere el papel",
          paragraphs: [
            "No todas las personas que ayudan quieren una app. Imprime una libreta para la mesa de noche o el refrigerador, con una hoja semanal de dosis para marcar con bolígrafo y una hoja de emergencia con a quién llamar. Si conectas Claude o ChatGPT, una foto de la hoja semanal ya marcada registra esa información.",
          ],
          image: {
            name: "booklet",
            alt: "La hoja semanal de medicamentos de la libreta de cuidado de Grandma Edie: cada dosis de la mañana, la noche y la hora de dormir por día de la semana, con casillas para marcar dada, omitida o rechazada, y espacios para escribir la hora de un medicamento que se toma solo cuando hace falta.",
          },
        },
        {
          id: "profile",
          icon: "profile",
          heading: "Un perfil de la persona a tu cuidado",
          paragraphs: [
            "Los datos que piden en cada recepción, en una sola página: cumpleaños, afecciones, alergias, seguro y contactos de emergencia en el orden en que se llama.",
          ],
          image: {
            name: "profile",
            alt: "El perfil de Grandma Edie: su nombre, cumpleaños y edad, grupo sanguíneo, idioma, alergias y sus afecciones con la fecha en que empezó cada una.",
          },
        },
      ],
    },
    {
      id: "good-to-know",
      heading: "Conviene saber",
      sections: [
        {
          id: "offline",
          icon: "offline",
          heading: "Funciona sin señal",
          paragraphs: [
            "En los hospitales y las salas de espera suele haber mala recepción. Caretook guarda una copia en tu teléfono, así que puedes leer, buscar y agregar registros donde sea, y todo se sincroniza cuando vuelves a tener conexión.",
          ],
          image: {
            name: "offline",
            alt: "La cronología de Grandma Edie en un teléfono sin conexión: una insignia de Sin conexión en el encabezado y un aviso que dice que los cambios se guardan en el dispositivo y se sincronizan al reconectar, con los registros de hoy a la vista.",
          },
        },
        {
          id: "search",
          icon: "search",
          heading: "Encuentra lo que sea",
          paragraphs: [
            "Busca en todo el historial, incluidos los registros, los medicamentos, los profesionales de salud y las tareas, para saber cuándo empezó algo o qué dijo un médico.",
          ],
          image: {
            name: "search",
            alt: "Resultados de la búsqueda de pressure en el grupo de cuidado de Grandma Edie: filtros por etiqueta, y después su médico de cabecera y su medicamento para la presión arterial, cada uno con su etiqueta Blood pressure.",
          },
        },
        {
          id: "assistants",
          icon: "assistant",
          heading: "Conecta tu propio Claude o ChatGPT",
          paragraphs: [
            "Si ya usas uno, conéctalo a un grupo de cuidado y pídele que te ponga al día o que te ayude a prepararte para una cita. Está desactivado hasta que un propietario lo activa. Lo que lee va a la empresa de IA que elegiste, bajo sus términos; Caretook no usa IA con tu información.",
          ],
          image: {
            name: "assistants",
            alt: "Un chat con Claude, conectado a Caretook: al preguntarle qué cambió con Grandma Edie esta semana, responde con lo que hay en la cronología de la familia: la visita al médico, tardes de confusión, una nueva hinchazón en el tobillo, algunas buenas noticias y un resurtido que toca en unos cinco días.",
          },
        },
      ],
    },
  ],

  cta: {
    id: "get-started",
    heading: "Aquí, cuando tu familia lo necesite",
    body: "Caretook es gratis para las familias. Únete a la lista de espera, o usa tu código de acceso si tienes uno.",
    actions: [
      { label: "Únete a la lista de espera", href: waitlistPath("es") },
      { label: "¿Tienes un código de acceso?", href: MARKETING_LINKS.join },
    ],
  },
} satisfies Translated<FeaturesContent>;
