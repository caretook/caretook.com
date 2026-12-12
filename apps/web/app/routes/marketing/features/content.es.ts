import type { ShowcaseContent, Translated } from "../sections/types";
import type { FeaturesContent } from "./content";

import { waitlistPath, MARKETING_LINKS } from "../site/pages";
import { PRICE_HEADLINE_ES } from "../site/price";

/**
 * Features in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. Jot is never
 * translated. The pictures show the English app: alt text says what each shows.
 *
 * Its sections are one flat list, where the English page has groups: the list
 * goes when the page is translated again (B-1953).
 */
export const contentEs = {
  meta: {
    title: "Funciones",
    description:
      "Qué incluye Caretook, el diario de cuidado compartido y gratuito: cronología, registros en segundos, modo fácil, libreta de cuidado para imprimir, notas en conjunto, medicamentos, tareas y más.",
  },

  intro: {
    eyebrow: PRICE_HEADLINE_ES,
    heading: "Todo lo que tu familia necesita para llevar el registro, en un solo lugar",
    lead: "Caretook reúne en un solo lugar compartido el cuidado de un ser querido: lo que pasó hoy, sus medicamentos y mediciones, lo que viene y las notas de cada visita. Así funciona cada parte.",
  },

  showcases: [
    {
      id: "timeline",
      icon: "timeline",
      heading: "Una sola cronología compartida",
      paragraphs: [
        "Todo lo que pasa en el día de tu ser querido va en una sola cronología, con lo más reciente primero y agrupado por día. Agrega una nota, un síntoma, una medición o un evento en unos pocos toques, y todo el grupo de cuidado lo ve al instante.",
        "Muéstrala en filas compactas o en tarjetas más amplias, y filtra solo notas, síntomas, eventos o signos vitales con un toque.",
      ],
      points: [
        "Síntomas con su intensidad, de 0 a 10",
        "Eventos como una visita, una caída o una recogida",
        "Cada registro muestra quién lo agregó y cuándo",
      ],
      image: {
        name: "timeline-rows",
        alt: "La cronología de Grandma Edie en un teléfono: la tarjeta de Hoy con su última presión arterial, el próximo evento, los medicamentos de la noche y una tarea vencida, y después los registros de hoy: una nota del almuerzo, dolor de rodilla, fisioterapia y una medición de presión arterial.",
      },
    },
    {
      id: "quick-entry",
      icon: "quickEntry",
      heading: "Anótalo en segundos, escrito o hablado",
      paragraphs: [
        "En un día difícil, una sola línea basta. Toca Jot y escríbela, o dila con el dictado de tu teléfono, por ejemplo “bp 130/85 hr 72, gave metformin, pain 4 left knee”, y Caretook la convierte en registros separados: las mediciones, una dosis y un síntoma.",
        "Cada parte aparece como una tarjeta antes de guardar nada, para que la revises, cambies el tipo de registro o la quites. Un solo toque en Guardar los guarda todos, y tienes unos segundos para deshacer.",
      ],
      points: [
        "Mediciones, síntomas, dosis, notas, eventos y tareas",
        "Entiende horas como “last night” o “Friday 2pm”",
        "Funciona en tu teléfono: lo que escribes no se envía a un servicio de IA",
        "Dilo con el dictado de tu teclado",
      ],
      image: {
        name: "quick-entry",
        alt: "Jot abierto en un teléfono con una línea escrita, leída como dos registros para guardar: una nota sobre caminar hasta el buzón con el andador y una medición de presión arterial de 128/76.",
      },
    },
    {
      id: "easy-mode",
      icon: "easyMode",
      heading: "Un modo fácil, para quien no se lleva bien con las apps",
      paragraphs: [
        "El modo fácil es una cronología más sencilla: lo que viene, con las dosis de ahora que se dan con un toque, las tareas que son tuyas y cuatro botones grandes para lo que más se registra.",
        "Cualquiera puede activarlo desde la página de la Cronología. Para un familiar que prefiere lo simple, dale uno de los roles más fáciles, y Caretook siempre se abrirá en modo fácil para esa persona.",
      ],
      points: [
        "Los ayudantes en vista fácil registran el cuidado y solo cambian sus propios registros",
        "Los observadores en vista fácil siguen lo que pasa y marcan las tareas que les asignaron",
        "Los propietarios y administradores eligen los cuatro botones del grupo",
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
        "No todas las personas que ayudan quieren una app. Imprime una libreta de cuidado para la mesa de noche, el refrigerador o una carpeta, y cualquiera podrá seguirla con un bolígrafo.",
        "Elige las páginas que quieras y imprime solo esas, como la hoja semanal de medicamentos, o la libreta completa. Cada página muestra el día en que se imprimió.",
        "Conecta tu propio Claude o ChatGPT y el papel vuelve a la app: fotografía una hoja semanal de medicamentos ya llenada y tu asistente registra sus dosis de las últimas dos semanas, agregando solo lo que aún no está registrado y avisándote de lo que no coincida.",
      ],
      points: [
        "El perfil: cumpleaños, indicación de reanimación, alergias, afecciones y una nota para quienes ayudan",
        "La lista de medicamentos y una hoja semanal para la mesa de noche, con una casilla para cada dosis",
        "Una hoja de emergencia: indicación de reanimación, a quién llamar, el seguro y el equipo de cuidado",
        "Profesionales de salud, contactos del equipo de cuidado y las tareas, con líneas en blanco para escribir nuevas",
      ],
      image: {
        name: "booklet",
        alt: "La hoja semanal de medicamentos de la libreta de cuidado de Grandma Edie: cada dosis de la mañana, la noche y la hora de dormir por día de la semana, con casillas para marcar dada, omitida o rechazada, y espacios para escribir la hora de un medicamento que se toma solo cuando hace falta.",
      },
    },
    {
      id: "notes-together",
      icon: "notes",
      heading: "Notas y eventos, escritos en conjunto",
      paragraphs: [
        "Empieza una nota con un toque y solo escribe: se guarda sobre la marcha. Tu hermana puede abrir la misma nota y agregar al mismo tiempo, y las dos personas ven aparecer lo que escribe la otra.",
        "Cuando alguien está escribiendo, la cronología lo indica, con un botón para unirte, así las notas de una visita quedan en un solo lugar en vez de tres chats.",
      ],
      points: [
        "Títulos, negritas y listas para las notas de una visita",
        "Ve quién más ha estado escribiendo",
        "Comparte con la familia un enlace a una nota",
      ],
      image: {
        name: "live-note",
        alt: "Un evento titulado Family lunch at the lake, abierto en un teléfono: hoy a las 4:30 p. m. en la casa del lago, con los planes del día y, arriba, las iniciales de la otra persona que lo está escribiendo.",
      },
    },
    {
      id: "live-now",
      icon: "family",
      heading: "Mira quién está escribiendo en este momento",
      paragraphs: [
        "Un aviso en la parte de arriba de la cronología muestra quién está escribiendo y qué, para que te unas o simplemente lo sigas. Un punto marca el registro que se está escribiendo.",
      ],
      image: {
        name: "live-now",
        alt: "La cronología con un aviso que dice que Jordan Ellis está escribiendo Yearly checkup, un botón para unirse y la nota al principio de los registros de hoy.",
      },
    },
    {
      id: "vitals",
      icon: "vitals",
      heading: "Signos vitales de un vistazo",
      paragraphs: [
        "Presión arterial, frecuencia cardíaca, temperatura, oxígeno, peso, glucosa, sueño y más. Las mediciones más recientes están al inicio de la cronología; ábrelas todas con un toque.",
        "Anota las mediciones en las unidades que acostumbras. Si un número parece raro, Caretook te pide que lo revises, y lo guarda de todos modos si es correcto.",
      ],
      image: {
        name: "vitals",
        alt: "Todos los signos vitales más recientes abiertos sobre la cronología: presión arterial, frecuencia cardíaca, oxígeno, temperatura, evacuación intestinal, orina, sueño, peso, glucosa y frecuencia respiratoria, cada uno con cuánto tiempo hace que se tomó.",
      },
    },
    {
      id: "medications",
      icon: "medications",
      heading: "Medicamentos y dosis",
      paragraphs: [
        "Mantén todos los medicamentos en una sola lista que comparte todo el grupo de cuidado: recetados, de venta libre y suplementos, cada uno con su dosis, indicaciones, para qué sirve, quién lo recetó y la farmacia. Los que se suspendieron quedan en el historial, con la fecha y el motivo.",
        "Agrupa las dosis en horarios como Mañana y Noche. El horario de hoy muestra lo que toca y lo que está atrasado, y registrar una dosis toma un toque: dada, omitida o rechazada.",
      ],
      points: [
        "Marca todo un horario como dado con un toque",
        "Medicamentos según necesidad, con una advertencia antes de pasar el máximo diario que definas",
        "Las dosis y los cambios de medicamentos aparecen en la cronología",
        "Las alergias junto a la lista y un aviso cuando el nombre de un medicamento coincide con una",
      ],
      image: {
        name: "medications",
        alt: "El horario de medicamentos de hoy de Grandma Edie: los horarios de Mañana y Noche, cada uno con un botón de Todo dado, unas gotas para los ojos a la hora de dormir y acetaminofén según necesidad.",
      },
    },
    {
      id: "todos",
      icon: "todos",
      heading: "Tareas, con un nombre asignado",
      paragraphs: [
        "Anota lo que hay que hacer y quién lo hace: llamar a la farmacia, pedir la cita de seguimiento, recoger la receta. Una tarea puede tener una persona, un día y una hora límite, y sus propias notas.",
      ],
      points: [
        "Repite una tarea a diario, cada semana o cada mes",
        "Vincula una tarea con un profesional de salud, un medicamento, una nota o un evento",
        "Muestra solo las que te asignaron",
        "Los observadores pueden marcar las tareas que les asignaron",
      ],
      image: {
        name: "todos",
        alt: "La lista de tareas compartida por día: comprar víveres y recoger el andador hoy, llamar a la farmacia mañana, cada una con la persona a quien está asignada.",
      },
    },
    {
      id: "planner",
      icon: "planner",
      heading: "Un planificador compartido",
      paragraphs: [
        "El Planificador muestra juntos los próximos eventos y tareas por día, lo más cercano primero, con los eventos pasados a una pestaña de distancia. Un evento puede repetirse, reprogramarse o cancelarse, y se conserva el motivo.",
        "Antes de una visita, Preparar esta visita reúne lo que cambió desde la última con ese profesional de salud (cambios de medicamentos, mediciones y síntomas) y lo pone al inicio de las notas del evento.",
      ],
      image: {
        name: "planner",
        alt: "La lista de próximos eventos del Planificador: las tareas de hoy y de mañana junto con un evento semanal de un grupo de caminata en el centro para personas mayores.",
      },
    },
    {
      id: "calendars",
      icon: "calendars",
      heading: "En tu propio calendario, con recordatorios",
      paragraphs: [
        "Cada persona puede ver los eventos y las tareas con fecha del grupo de cuidado en el calendario que ya usa: suscríbete a un calendario con un enlace propio o conecta Google Calendar. Cuando un ayudante cambia la hora de un evento en Google Calendar, también cambia en Caretook.",
        "Activa los correos de recordatorio y elige cuándo llegan, desde la noche anterior hasta 30 minutos antes. Todo está en la configuración del grupo, en Calendario y recordatorios.",
      ],
      points: [
        "Los recordatorios están desactivados hasta que los actives, y cada persona define los suyos",
        "El recordatorio de una tarea llega solo a la persona a quien está asignada",
        "Fuera de Caretook, un evento muestra solo para quién es y cuándo, a menos que elijas incluir los detalles",
        "Con Google, Caretook agrega un calendario propio y no puede ver tus otros calendarios",
      ],
      image: {
        name: "calendars",
        alt: "La configuración de Calendario y recordatorios: un interruptor para los correos de recordatorio, un botón para crear un calendario privado y Google Calendar.",
      },
    },
    {
      id: "sharing",
      icon: "invite",
      heading: "La familia, con el acceso adecuado",
      paragraphs: [
        "Un grupo de cuidado es el espacio compartido de la persona a tu cuidado. Invita solo a quienes ella acepte, y dale un rol a cada persona.",
      ],
      points: [
        "Los propietarios y administradores gestionan quién está en el grupo",
        "Los ayudantes agregan y editan registros",
        "Los observadores siguen lo que pasa y no cambian nada, salvo marcar una tarea que les asignaron",
        "Cualquiera puede salir de un grupo cuando quiera",
      ],
      image: {
        name: "members",
        alt: "La cronología de Grandma Edie como la ve un familiar con rol de observador en vista fácil: el próximo evento y los registros de hoy, sin nada que agregar ni cambiar.",
      },
    },
    {
      id: "providers",
      icon: "providers",
      heading: "Profesionales de salud y contactos",
      paragraphs: [
        "Guarda los médicos, consultorios, farmacias y otros ayudantes en un solo directorio que comparte todo el grupo de cuidado, para que nadie tenga que buscar un número de teléfono en medio de un día difícil.",
        "Cada profesional de salud tiene sus teléfonos, dirección y sitio web, y una página de notas compartidas a la que cualquiera del grupo puede agregar, como las notas de un registro.",
      ],
      points: [
        "Marca al médico principal y conserva a los profesionales anteriores en el historial",
        "Médicos vinculados a su consultorio",
        "Llama, pide indicaciones para llegar o abre el sitio web desde la página de un profesional",
        "Menciona a un profesional en una nota con @",
      ],
      image: {
        name: "providers",
        alt: "El directorio de profesionales de salud de Grandma Edie: su farmacia, médicos, consultorio de medicina familiar, auxiliar de salud en casa y hospital, cada uno con un botón para llamar.",
      },
    },
    {
      id: "care-periods",
      icon: "carePeriods",
      heading: "Casa, hospital, rehabilitación: dónde está ahora",
      paragraphs: [
        "Anota dónde se encuentra tu ser querido y cuándo cambió: en casa, en urgencias, en el hospital, en rehabilitación, en una residencia asistida, en cuidado de la memoria, en un hogar de ancianos o en cuidados paliativos. La cronología lo muestra en cada día, por ejemplo “En el hospital · día 4”.",
        "Cada estancia conserva su lugar, la habitación y la cama, y sus propias notas compartidas.",
      ],
      points: [
        "Una marca en la cronología donde empezó cada estancia",
        "Se sugiere cuando un evento menciona un ingreso o un alta",
        "Busca dentro de una sola estancia",
      ],
      image: {
        name: "care-periods",
        alt: "Dónde ha estado el cuidado de Grandma Edie: en casa ahora, en el día 15, después de una breve hospitalización programada por la rodilla y cinco días en rehabilitación.",
      },
    },
    {
      id: "profile",
      icon: "profile",
      heading: "Un perfil de la persona a tu cuidado",
      paragraphs: [
        "Una página con los datos que la gente siempre pide: nombre, cumpleaños y edad, grupo sanguíneo, indicación de reanimación, idioma, afecciones y alergias, y una nota para quienes ayudan.",
        "Su teléfono, dirección y seguro también están ahí, y solo los ven los propietarios, administradores y ayudantes.",
      ],
      points: [
        "Afecciones, con quién las diagnosticó y quién las atiende",
        "Promedios de las mediciones de los últimos 7 y 30 días",
        "Contactos de emergencia, en el orden en que se llama",
        "Cada familiar elige cuáles de sus propios datos de contacto ve el grupo",
      ],
      image: {
        name: "profile",
        alt: "El perfil de Grandma Edie: su nombre, cumpleaños y edad, grupo sanguíneo, idioma, alergias y sus afecciones con la fecha en que empezó cada una.",
      },
    },
    {
      id: "search",
      icon: "search",
      heading: "Encuentra lo que sea, incluso sin conexión",
      paragraphs: [
        "Busca en un grupo de cuidado desde la lupa del encabezado: registros de la cronología, profesionales de salud, medicamentos, afecciones y tareas. La búsqueda se hace en tu teléfono, así que funciona sin señal.",
      ],
      points: [
        "Las coincidencias se resaltan, con las palabras que las rodean",
        "Pon una frase entre comillas, o deja fuera una palabra con un signo menos",
        "Limita una búsqueda a un período de cuidado",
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
        "Si ya usas Claude o ChatGPT, puedes conectarlo a un grupo de cuidado y pedirle que te ponga al día o que te ayude a prepararte para un evento. Lee lo que tú puedes ver en ese grupo y, si puedes agregar registros, puede agregarlos por ti, cada uno marcado con el nombre del asistente.",
        "Está desactivado hasta que un propietario lo active en la configuración del grupo, en Asistentes. La dirección que debes darle a tu asistente y los pasos para cada uno están ahí y en Configuración, en Dispositivos, donde también puedes desconectarlo.",
        "Es tu asistente, bajo los términos de su fabricante: lo que lee va al proveedor de IA que elegiste. Caretook no usa IA con tu información.",
      ],
      points: [
        "Un grupo de cuidado por cada conexión",
        "El asistente de un observador puede leer, pero no agregar",
        "Los propietarios pueden dejar todas las conexiones solo de lectura, o desactivarlas todas",
        "Los teléfonos, correos y direcciones de los familiares y de la persona a tu cuidado nunca se envían",
        "Lee una foto de la hoja semanal de medicamentos impresa y registra sus dosis, sin cambiar nunca una ya registrada",
      ],
      image: {
        name: "assistants",
        alt: "Un chat con Claude, conectado a Caretook: al preguntarle qué cambió con Grandma Edie esta semana, responde con lo que hay en la cronología de la familia: la visita al médico, tardes de confusión, una nueva hinchazón en el tobillo, algunas buenas noticias y un resurtido que toca en unos cinco días.",
      },
    },
    {
      id: "offline",
      icon: "offline",
      heading: "Funciona sin señal",
      paragraphs: [
        "En los hospitales y las salas de espera suele haber mala recepción. Caretook guarda una copia de tu grupo de cuidado en tu teléfono, así que puedes seguir leyendo y agregando registros sin señal. Todo se sincroniza en cuanto vuelves a tener conexión.",
      ],
      image: {
        name: "offline",
        alt: "La cronología de Grandma Edie en un teléfono sin conexión: una insignia de Sin conexión en el encabezado y un aviso que dice que los cambios se guardan en el dispositivo y se sincronizan al reconectar, con los registros de hoy a la vista.",
      },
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
} satisfies Translated<Omit<FeaturesContent, "groups">> & { showcases: ShowcaseContent[] };
