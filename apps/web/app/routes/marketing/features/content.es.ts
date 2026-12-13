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
      intro:
        "Desde las rutinas diarias hasta los cambios graduales, ten una visión completa de cómo está la persona que cuidas.",
      sections: [
        {
          id: "timeline",
          label: "Cronología",
          icon: "timeline",
          heading: "Una sola cronología compartida",
          paragraphs: [
            "Ponte al día con lo de hoy o repasa las notas, los síntomas y las mediciones de las últimas semanas para ver qué ha cambiado. Cada registro muestra quién lo agregó y cuándo.",
          ],
          image: {
            name: "timeline-rows",
            alt: "La cronología de Grandma Edie en un teléfono: la tarjeta de Hoy con su última presión arterial, el próximo evento, los medicamentos de la noche y una tarea vencida, y después los registros de hoy: una nota del almuerzo, dolor de rodilla, fisioterapia y una medición de presión arterial.",
          },
        },
        {
          id: "quick-entry",
          label: "Jot",
          icon: "quickEntry",
          // Differs from the English on purpose: outside English, Jot saves one plain note (`jotMode`).
          heading: "Anótalo con Jot, escrito o hablado",
          paragraphs: [
            "Cuando tienes poco tiempo, basta con escribir o decir una frase. Jot la guarda como una nota en español.",
          ],
          image: {
            name: "quick-entry",
            alt: "Jot abierto en un teléfono con una línea escrita, leída como dos registros para guardar: una nota sobre caminar hasta el buzón con el andador y una medición de presión arterial de 128/76.",
          },
        },
        {
          id: "symptoms",
          label: "Síntomas",
          icon: "symptoms",
          heading: "Síntomas, de 0 a 10",
          paragraphs: [
            "Si el médico pregunta si el dolor ha empeorado, puedes comparar la intensidad de hoy con la de la semana pasada.",
          ],
          image: {
            name: "symptoms",
            alt: "La cronología de Grandma Edie en un teléfono, filtrada por síntomas: dolor de rodilla con intensidad 4 de 10 hoy, mareo con 2, fatiga y un dolor de rodilla anterior con 6, cada uno en su día.",
          },
        },
        {
          id: "vitals",
          label: "Signos vitales",
          icon: "vitals",
          heading: "Signos vitales de un vistazo",
          paragraphs: [
            "Consulta de un vistazo la presión arterial, la glucosa y otras mediciones recientes, junto con la hora de cada registro.",
          ],
          image: {
            name: "vitals",
            alt: "Todos los signos vitales más recientes abiertos sobre la cronología: presión arterial, frecuencia cardíaca, oxígeno, temperatura, evacuación intestinal, orina, sueño, peso, glucosa y frecuencia respiratoria, cada uno con cuánto tiempo hace que se tomó.",
          },
        },
        {
          id: "care-periods",
          label: "Períodos",
          icon: "carePeriods",
          heading: "Casa, hospital, rehabilitación: dónde está ahora",
          paragraphs: [
            "Consulta cuánto tiempo lleva en casa y cuándo fue su última estancia en el hospital o en rehabilitación.",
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
          label: "Medicamentos",
          icon: "medications",
          heading: "Medicamentos y dosis",
          paragraphs: [
            "Cuando alguien más se hace cargo, puede ver en el horario compartido qué dosis ya se dieron y cuál toca después.",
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
      intro: "Ten claro quién irá a la consulta, qué dijo el médico y quién se encargará del seguimiento.",
      sections: [
        {
          id: "notes-together",
          label: "Notas",
          icon: "notes",
          alsoAt: ["live-now"],
          heading: "Notas, escritas en conjunto",
          paragraphs: [
            "Tú y tu hermana pueden escribir en la misma nota durante la consulta, aunque una participe por teléfono.",
          ],
          image: {
            name: "live-note",
            alt: "Un evento titulado Family lunch at the lake, abierto en un teléfono: hoy a las 4:30 p. m. en la casa del lago, con los planes del día y, arriba, las iniciales de la otra persona que lo está escribiendo.",
          },
        },
        {
          id: "planner",
          label: "Planificador",
          icon: "planner",
          alsoAt: ["calendars"],
          heading: "Un planificador compartido",
          paragraphs: [
            "Consulta las próximas citas en tu calendario habitual. Antes de cada consulta, repasa qué ha cambiado desde la última visita con ese profesional.",
          ],
          image: {
            name: "planner",
            alt: "La lista de próximos eventos del Planificador: las tareas de hoy y de mañana junto con un evento semanal de un grupo de caminata en el centro para personas mayores.",
          },
        },
        {
          id: "todos",
          label: "Tareas",
          icon: "todos",
          heading: "Lo que hay que hacer, y quién se encarga",
          paragraphs: [
            "Cuando alguien ofrece ayuda, puede ver qué queda pendiente y encargarse de una tarea como recoger un medicamento.",
          ],
          image: {
            name: "todos",
            alt: "La lista de tareas compartida por día: comprar víveres y recoger el andador hoy, llamar a la farmacia mañana, cada una con la persona a quien está asignada.",
          },
        },
        {
          id: "providers",
          label: "Profesionales",
          icon: "providers",
          heading: "Profesionales de salud y contactos",
          paragraphs: [
            "Quien esté ayudando puede encontrar el teléfono del médico o la farmacia sin esperar una respuesta en el chat familiar.",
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
      intro: "Algunos familiares ayudan todos los días. Otros solo quieren saber cómo van las cosas.",
      sections: [
        {
          id: "sharing",
          label: "Acceso",
          icon: "invite",
          heading: "La familia, con el acceso adecuado",
          paragraphs: [
            "Con el permiso de la persona que cuidas, invita a familiares a seguir las novedades o a mantener el diario al día.",
          ],
          image: {
            name: "members",
            alt: "La cronología de Grandma Edie como la ve un familiar con rol de observador en vista fácil: el próximo evento y los registros de hoy, sin nada que agregar ni cambiar.",
          },
        },
        {
          id: "easy-mode",
          label: "Modo fácil",
          icon: "easyMode",
          heading: "Un modo fácil, para quien no se lleva bien con las apps",
          paragraphs: [
            "Una pantalla sencilla con las tareas de hoy y cuatro botones grandes facilita la participación de quienes tienen poca experiencia con las apps.",
          ],
          image: {
            name: "easy-mode",
            alt: "La cronología en modo fácil: el próximo evento, botones grandes para sus medicamentos, el sueño, una nota sobre su día y la evacuación intestinal, un cuadro para anotar lo que pasó y después los registros de hoy.",
          },
        },
        {
          id: "booklet",
          label: "Libreta",
          icon: "print",
          heading: "Una libreta de cuidado, para quien prefiere el papel",
          paragraphs: [
            "La libreta impresa incluye los contactos de emergencia y una hoja semanal para marcar cada dosis a mano.",
          ],
          image: {
            name: "booklet",
            alt: "La hoja semanal de medicamentos de la libreta de cuidado de Grandma Edie: cada dosis de la mañana, la noche y la hora de dormir por día de la semana, con casillas para marcar dada, omitida o rechazada, y espacios para escribir la hora de un medicamento que se toma solo cuando hace falta.",
          },
        },
        {
          id: "profile",
          label: "Perfil",
          icon: "profile",
          heading: "Un perfil de la persona a tu cuidado",
          paragraphs: [
            "Cuando un médico nuevo pregunta por alergias, seguro o antecedentes médicos, tienes los datos en una sola página.",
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
      intro: "Ponte al día antes de la consulta, aunque tengas poco tiempo.",
      sections: [
        {
          id: "offline",
          label: "Sin señal",
          icon: "offline",
          heading: "Funciona sin señal",
          paragraphs: [
            "Aunque no haya señal en la sala de espera, puedes leer y añadir notas. Los cambios se sincronizan cuando recuperas la conexión.",
          ],
          image: {
            name: "offline",
            alt: "La cronología de Grandma Edie en un teléfono sin conexión: una insignia de Sin conexión en el encabezado y un aviso que dice que los cambios se guardan en el dispositivo y se sincronizan al reconectar, con los registros de hoy a la vista.",
          },
        },
        {
          id: "search",
          label: "Búsqueda",
          icon: "search",
          heading: "Encuentra lo que sea",
          paragraphs: [
            "Encuentra la primera mención de un síntoma o lo que dijo el médico, aunque no recuerdes la fecha.",
          ],
          image: {
            name: "search",
            alt: "Resultados de la búsqueda de pressure en el grupo de cuidado de Grandma Edie: filtros por etiqueta, y después su médico de cabecera y su medicamento para la presión arterial, cada uno con su etiqueta Blood pressure.",
          },
        },
        {
          id: "assistants",
          label: "Asistentes de IA",
          icon: "assistant",
          heading: "Conecta tu propio Claude o ChatGPT",
          paragraphs: [
            "Si un propietario del grupo lo activa, Claude o ChatGPT pueden ayudarte a preparar una consulta. El proveedor de IA recibe los datos que lee y aplica sus propias condiciones. Caretook no usa IA con tu información.",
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
