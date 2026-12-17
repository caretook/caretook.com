import { layoutContentEs } from "../layout/content.es";
import type { Translated } from "../sections/types";
import type { FeaturesContent } from "./content";

import { waitlistPath, MARKETING_LINKS } from "../site/pages";

/**
 * Features in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. Jot is never
 * translated. The pictures show the app in Spanish (the sample entries stay English).
 */
export const contentEs = {
  meta: {
    title: "Funciones: notas de cuidado, medicamentos y citas",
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
          heading: "Una sola cronología compartida",
          paragraphs: [
            "Ponte al día con lo de hoy o repasa las notas, los síntomas y las mediciones de las últimas semanas para ver qué ha cambiado. Cada registro muestra quién lo agregó y cuándo.",
          ],
          image: {
            name: "timeline-rows",
            alt: "La cronología de Grandma Edie en un teléfono: una línea de hoy con una tarea vencida, su última presión arterial y el próximo evento, y después los registros de hoy: su grupo de caminata, un plan para el día, acetaminofén administrado, rigidez en la rodilla y los medicamentos de la mañana.",
          },
        },
        {
          id: "quick-entry",
          label: "Jot",
          // Differs from the English on purpose: outside English, Jot saves one plain note (`jotMode`).
          heading: "Anótalo con Jot, escrito o hablado",
          paragraphs: [
            "Cuando tienes poco tiempo, basta con escribir o decir una frase. Jot la guarda como una nota en español.",
          ],
          image: {
            name: "quick-entry",
            alt: "Jot abierto en un teléfono con una línea escrita sobre caminar hasta el buzón con el andador y una presión arterial de 128/76, lista para guardarse como una nota.",
          },
        },
        {
          id: "symptoms",
          label: "Síntomas",
          heading: "Síntomas, de 0 a 10",
          paragraphs: [
            "Si el médico pregunta si el dolor ha empeorado, puedes comparar la intensidad de hoy con la de la semana pasada.",
          ],
          image: {
            name: "symptoms",
            alt: "La cronología de Grandma Edie en un teléfono, filtrada por síntomas: rigidez en la rodilla con intensidad 2 de 10 hoy, confusión con 3 y dolor de rodilla con 4 ayer, y después fatiga y mareo, cada uno en su día.",
          },
        },
        {
          id: "vitals",
          label: "Signos vitales",
          heading: "Signos vitales de un vistazo",
          paragraphs: [
            "Consulta de un vistazo la presión arterial, la glucosa y otras mediciones recientes, junto con la hora de cada registro.",
          ],
          image: {
            name: "vitals",
            alt: "La tarjeta de Hoy abierta con todos los signos vitales más recientes: presión arterial, frecuencia cardíaca, sueño, evacuación intestinal, orina, temperatura, oxígeno, glucosa, peso y frecuencia respiratoria, cada uno con cuánto tiempo hace que se tomó, sobre la cronología filtrada por signos vitales.",
          },
        },
        {
          id: "care-periods",
          label: "Períodos",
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
          label: "Hoy",
          heading: "Lo que ya se dio y lo que sigue",
          paragraphs: [
            "Consulta qué dosis tocan, cuáles ya se dieron y quién las dio. Marca toda la ronda de la mañana como dada con un solo toque.",
          ],
          image: {
            name: "medications",
            alt: "El horario de medicamentos de hoy de Grandma Edie: la ronda de la mañana ya dada, con quién la dio, la de la noche a continuación con un botón de Todo dado, unas gotas para los ojos a la hora de dormir y acetaminofén según necesidad.",
          },
        },
        {
          id: "med-schedules",
          label: "Horarios",
          heading: "Un horario que se adapta a la vida real",
          paragraphs: [
            "Dos veces al día, cada seis horas o solo cuando haga falta. Caretook te avisa si es demasiado pronto para otra dosis.",
          ],
          image: {
            name: "med-schedules",
            alt: "Las rondas de medicamentos de Grandma Edie, una de cada tipo: la de la mañana y la de la noche a una hora fija, unas gotas para los ojos cada 6 horas y un medicamento para el dolor de rodilla según necesidad, hasta 4 al día y con al menos 6 horas entre dosis.",
          },
        },
        {
          id: "med-details",
          label: "Detalles",
          heading: "Para qué es cada uno",
          paragraphs: [
            "Ten juntos el motivo, quién lo recetó, la farmacia y los resurtidos que quedan, para que cualquiera pueda responder las preguntas del médico.",
          ],
          image: {
            name: "med-details",
            alt: "La página de un medicamento: metformina, con receta, mañana y noche para la diabetes tipo 2, con su alergia a la penicilina, quién lo recetó y la farmacia, cada uno con un botón para llamar, y 2 resurtidos restantes.",
          },
        },
        {
          id: "med-changes",
          label: "Cambios",
          heading: "Lo nuevo y lo que se suspendió",
          paragraphs: [
            "Cada inicio, suspensión y cambio de dosis queda en la cronología, listo para la próxima cita.",
          ],
          image: {
            name: "med-changes",
            alt: "La cronología de Grandma Edie filtrada por cambios de medicamentos: se empezó el calcio con vitamina D, se suspendió la oxibutinina por efectos secundarios y el lisinopril pasó de 5 mg a 10 mg, cada cambio en su día.",
          },
        },
      ],
    },
    {
      id: "planning",
      heading: "Citas y planes",
      intro: "Ten claro quién irá a la cita, qué dijo el médico y quién se encargará del seguimiento.",
      sections: [
        {
          id: "notes-together",
          label: "Notas",
          alsoAt: ["live-now"],
          heading: "Notas, escritas en conjunto",
          paragraphs: [
            "Tú y tu hermana pueden escribir en la misma nota durante la cita, aunque una participe por teléfono.",
          ],
          image: {
            name: "live-note",
            alt: "Un evento titulado Family lunch at the lake house, abierto en un teléfono: la hora, el lugar y los planes del día y, arriba, las iniciales de la otra persona que lo está escribiendo.",
          },
        },
        {
          id: "planner",
          label: "Planificador",
          alsoAt: ["calendars"],
          heading: "Un planificador compartido",
          paragraphs: [
            "Consulta las próximas citas en tu calendario habitual. Antes de cada cita, repasa qué ha cambiado desde la última vez que vieron a ese profesional.",
          ],
          image: {
            name: "planner",
            alt: "La lista de próximos del Planificador, con tareas y eventos juntos: recoger víveres, fisioterapia y una cena en casa de la tía June hoy, y mañana una llamada a la farmacia y un control de cardiología, cada uno con quién se encarga.",
          },
        },
        {
          id: "todos",
          label: "Tareas",
          heading: "Lo que hay que hacer, y quién se encarga",
          paragraphs: [
            "Cuando alguien ofrece ayuda, puede ver qué queda pendiente y encargarse de una tarea como recoger un medicamento.",
          ],
          image: {
            name: "todos",
            alt: "La lista de tareas compartida por día: pedir la vacuna contra la gripe, vencida desde ayer, y después lo de hoy: víveres, focos para la luz de noche, una llamada a June y recoger el andador, cada una con la persona asignada o un botón para encargarse.",
          },
        },
        {
          id: "providers",
          label: "Profesionales",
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
          heading: "Una libreta de cuidado, para quien prefiere el papel",
          paragraphs: [
            "Imprime las páginas que necesites y complétalas a mano: dosis, comidas, síntomas, tareas y notas de cada cita. También incluye los contactos de emergencia y su rutina diaria.",
          ],
          image: {
            name: "booklet",
            alt: "Cuatro páginas de la libreta de cuidado de Grandma Edie en abanico: delante, el registro del día, con filas en blanco para la hora, el dolor, la temperatura, la presión arterial, las comidas, los líquidos, los síntomas y las notas, y un recuadro para la siguiente persona; detrás, las dosis según necesidad, la hoja semanal de medicamentos y la lista de tareas.",
          },
        },
        {
          id: "profile",
          label: "Perfil",
          heading: "Un perfil de la persona a tu cuidado",
          paragraphs: [
            "Cuando un médico nuevo pregunta por alergias, seguro o antecedentes médicos, tienes los datos en una sola página.",
          ],
          image: {
            name: "profile",
            alt: "El perfil de Grandma Edie: su nombre, cumpleaños y edad, tipo de sangre, idioma, dirección, una alergia a la penicilina y el comienzo de la lista de sus afecciones.",
          },
        },
      ],
    },
    {
      id: "good-to-know",
      heading: "Conviene saber",
      intro: "Ponte al día antes de una cita, aunque tengas poco tiempo.",
      sections: [
        {
          id: "offline",
          label: "Sin señal",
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
          heading: "Encuentra lo que sea",
          paragraphs: [
            "Encuentra la primera mención de un síntoma o lo que dijo el médico, aunque no recuerdes la fecha.",
          ],
          image: {
            name: "search",
            alt: "Resultados de la búsqueda de pressure en el grupo de cuidado de Grandma Edie: su médico de cabecera y su medicamento para la presión arterial, cada uno con su etiqueta Blood pressure, y después la presión alta entre sus afecciones.",
          },
        },
        {
          id: "assistants",
          label: "Asistentes de IA",
          heading: "Conecta tu propio Claude o ChatGPT",
          paragraphs: [
            "Si un propietario del grupo lo activa, Claude o ChatGPT pueden ayudarte a ponerte al día antes de una cita. El proveedor de IA recibe los datos que lee y aplica sus propias condiciones. Caretook en sí no usa IA con los registros de tu grupo de cuidado.",
          ],
          image: {
            name: "assistants",
            alt: "Un chat con Claude, conectado a Caretook: al preguntarle qué cambió con Grandma Edie esta semana, responde con lo que hay en la cronología de la familia: la cita con el médico, tardes de confusión, una nueva hinchazón en el tobillo, algunas buenas noticias y un resurtido que toca en unos cinco días.",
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
      { label: layoutContentEs.header.demo, href: MARKETING_LINKS.demo },
      { label: "¿Tienes un código de acceso?", href: MARKETING_LINKS.join },
    ],
  },
} satisfies Translated<FeaturesContent>;
