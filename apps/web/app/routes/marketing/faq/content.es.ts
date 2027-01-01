import type { FaqItem, Translated } from "../sections/types";
import type { FaqContent } from "./content";

import { foundersPath, pagePath } from "../site/pages";
import { PRICE_PROMISE_ES } from "../site/price";

/**
 * The FAQ in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). Reviewed: false. Privacy,
 * security and data-deletion answers promise what the English ones do: a
 * person checks them against the English before launch.
 */
export const contentEs = {
  meta: {
    title: "Preguntas frecuentes",
    description:
      "Respuestas sobre Caretook, el diario de cuidado compartido y gratuito: cuánto cuesta, quién ve qué, la seguridad, usarlo sin conexión, salir de un grupo de cuidado y eliminar tus datos.",
  },

  intro: {
    heading: "Preguntas y respuestas",
    lead: "Lo que más nos preguntan las familias. Si tu pregunta no está aquí, escríbenos desde la página de contacto.",
  },

  tools: {
    search: "Buscar en preguntas y respuestas",
    help: "¿No encuentras la respuesta?",
    contact: "Escríbenos",
    howTo: "¿Quieres ver cómo funciona algo?",
    helpSite: "Ir al sitio de ayuda (en inglés)",
    empty: "No hay preguntas que coincidan.",
    clear: "Borrar búsqueda",
    matches: "Resultados",
  },
  groups: [
    {
      id: "getting-started",
      heading: "Cómo empezar",
      items: [
        {
          question: "¿Cuánto cuesta Caretook?",
          answer: [PRICE_PROMISE_ES],
          support: `Si quieres ayudar a cubrir lo que cuesta mantener Caretook, puedes [apoyar a Caretook](${pagePath("support", "es")}).`,
        },
        {
          question: "¿Por qué Caretook es gratis?",
          answer: [
            "Los dos hemos cuidado a un familiar, y sabemos cuánto cuesta ya, en tantos sentidos. Hacemos Caretook nosotros mismos y ponemos nuestro tiempo: Bo lleva 20 años creando software, y Tedder es trabajadora social clínica. Por ahora, los dos pagamos lo que cuesta mantenerlo. No mostramos anuncios ni vendemos tu información.",
            "Todavía no sabemos cuánto costaría atender a miles de familias. Por eso dejamos entrar a pocas familias a la vez, mientras aprendemos si Caretook de verdad ayuda. Si es así, planeamos solicitar subvenciones para que más familias puedan usarlo.",
          ],
        },
        {
          question: "¿Cómo entro?",
          answer: [
            "Caretook es solo por invitación por ahora. Dejamos entrar a las familias solo tan rápido como los dos podemos atenderlas. Pide unirte: revisamos cada solicitud y te enviamos una invitación por correo cuando tu familia pueda empezar. Si alguien te dio un código de acceso, o un familiar te invitó, puedes empezar de inmediato.",
          ],
        },
        {
          question: "¿Qué les piden a las familias que se unen?",
          answer: [
            "Les pedimos a quienes cuidan a un familiar que prueben Caretook en su día a día y nos cuenten qué les sirvió, qué les costó y qué faltó.",
          ],
        },
        {
          question: "¿Para quién es Caretook?",
          answer: [
            "Para familias y amistades que cuidan a alguien juntas: hijos adultos que cuidan a un padre o una madre, parejas, hermanos y cualquier otra persona que ayude. Está hecho para quienes cuidan, no para clínicas ni agencias.",
          ],
        },
        {
          question: "¿Quién está detrás de Caretook?",
          answer: [
            `Bo y Tedder, una pareja que lo creó después de cuidar cada quien a su padre. [Lee por qué lo creamos](${foundersPath("es")}).`,
          ],
        },
        {
          question: "¿En qué se diferencia de un chat de grupo?",
          answer: [
            "Un chat de grupo sirve para dar noticias, pero no para volver a encontrarlas. Caretook mantiene los medicamentos, las mediciones, los síntomas y las notas de las citas en orden y fáciles de buscar, así que “¿cuándo empezó eso?” es una búsqueda, no un buen rato deslizando la pantalla. Un familiar que se une después puede leer todo el historial.",
          ],
        },
        {
          question: "¿Tengo que instalar una app?",
          answer: [
            "No es obligatorio. Hablarle a Jot y agregar el PDF de un informe de laboratorio funciona en cualquier dispositivo. Pero si eres quien tiene los frascos de medicinas, descarga la app para iPhone o Android: toma una foto de la etiqueta y Jot completa los datos.",
          ],
        },
        {
          question: "¿Puedo llevar el registro de más de una persona?",
          answer: [
            "Sí. Cada persona tiene su propio grupo de cuidado, con sus propios miembros y su propia privacidad. Puedes crear hasta tres, y unirte a cualquier otro al que te inviten.",
          ],
        },
        {
          question: "¿Sirve Caretook para alguien que no usa apps?",
          answer: [
            "Sí. El modo fácil le da una pantalla más sencilla con botones grandes. Para quien prefiere no usar ninguna app, imprime una libreta de cuidado para completar con bolígrafo, con páginas para dosis, comidas, síntomas, tareas y citas.",
          ],
        },
      ],
    },
    {
      id: "sharing-and-roles",
      heading: "Compartir y roles",
      items: [
        {
          question: "¿Quién puede ver lo que escribimos?",
          answer: [
            "Solo los miembros de tu grupo de cuidado. Cada grupo de cuidado es su propio espacio privado, y nadie fuera de él puede ver su cronología, sus notas ni sus miembros.",
            "El personal de Caretook no revisa tu información de cuidado. Solo la miramos cuando pides ayuda que lo requiere, o para investigar un problema de seguridad o una falla que pueda haber expuesto o dañado tu información. Nuestras reglas nos exigen dejarlo registrado y avisar después a los propietarios de tu grupo. Los informes de problemas son distintos: cuando alguien nos envía uno, lo abrimos, y puede mostrar información de cuidado. Registramos cada vez que abrimos uno, pero no avisamos a los propietarios del grupo.",
          ],
        },
        {
          question: "¿Cuál es la diferencia entre un observador y un ayudante?",
          answer: [
            "Los ayudantes pueden agregar, editar y eliminar registros y escribir notas. Los observadores pueden seguir la cronología, los medicamentos y el Planificador, pero no cambiarlos, salvo marcar una tarea que les asignaron, lo que le viene bien a un pariente que quiere estar al tanto. Un observador puede ver la dirección de la casa de la persona a tu cuidado, pero no su teléfono, su correo electrónico ni su seguro.",
            "Los ayudantes también pueden actualizar el perfil de la persona a su cuidado, salvo los contactos de emergencia. Los propietarios y administradores gestionan el grupo: le cambian el nombre, cambian roles y quitan miembros, y gestionan los contactos de emergencia.",
          ],
        },
        {
          question: "¿Quién decide a quién se invita?",
          answer: [
            "La persona a tu cuidado va primero. Te pedimos que invites solo a las personas con quienes ella acepte compartir. Los propietarios y administradores envían las invitaciones y pueden quitar a alguien en cualquier momento.",
          ],
        },
      ],
    },
    {
      id: "privacy-and-security",
      heading: "Privacidad y seguridad",
      items: [
        {
          question: "¿Cómo se protege nuestra información?",
          answer: [
            "Tu información va cifrada cuando viaja entre tu teléfono y nuestros servidores, y cifrada donde se guarda. El acceso se comprueba en nuestros servidores en cada lectura y cada cambio, así que cada persona obtiene solo lo que su rol permite.",
            "Cada teléfono guarda una copia de sus grupos de cuidado para que la app funcione sin conexión. Al cerrar sesión, esa copia se borra del teléfono.",
          ],
        },
        {
          question: "¿Está Caretook cubierto por HIPAA?",
          answer: [
            `No. HIPAA se aplica a los proveedores de atención médica, las aseguradoras y las empresas que trabajan para ellos. Caretook es una herramienta que las familias usan por su cuenta, así que queda fuera de esa ley. Otras leyes de privacidad sí se nos aplican, y nuestros propios compromisos están en la [política de privacidad](${pagePath("privacy", "es")}) y en el [aviso sobre datos de salud del consumidor](${pagePath("health-data-privacy", "es")}).`,
          ],
        },
        {
          question: "¿Venden nuestros datos o muestran anuncios?",
          answer: [
            "No. Nunca mostramos anuncios, nunca vendemos ni alquilamos tu información, y ninguna herramienta de publicidad o analítica puede ver tus datos de cuidado.",
          ],
        },
        {
          question: "¿Usa Caretook IA con nuestra información?",
          answer: [
            "En tu propio dispositivo. Cuando tomas una foto, la lee tu teléfono, no una empresa en algún lugar. No enviamos los registros de tu familia a ninguna empresa de IA, y nunca dejamos que nadie entrene IA con ellos. Conectar tu propio asistente es decisión tuya.",
            `Nuestro equipo puede usar herramientas de IA con un mensaje o un reporte de problema que nos envíes. Nuestra [política de privacidad](${pagePath("privacy", "es")}#ai) explica cómo.`,
          ],
        },
        {
          question: "¿Puedo conectar mi propio asistente de IA, como Claude o ChatGPT?",
          answer: [
            "Sí, si un propietario de tu grupo de cuidado lo activó (está desactivado hasta que lo haga). Al conectarlo, lo que puedes ver en ese grupo va al proveedor de IA que elegiste, bajo los términos de ese proveedor. Los datos de contacto de los miembros y de la persona a su cuidado no se envían, salvo que alguien los haya puesto en una nota, en el lugar de una cita o en otro texto, o que aparezcan en una imagen. Las fotos y los documentos no se envían, salvo que un propietario permita que los asistentes vean los archivos. No guardamos registro de lo que leyó el asistente, solo de que lo conectaste y de cuándo se usó por última vez.",
            "Puedes desconectarlo en Configuración, en Dispositivos, y un propietario puede desactivarlo para todo el grupo.",
          ],
        },
      ],
    },
    {
      id: "using-caretook",
      heading: "Cómo usar Caretook",
      items: [
        {
          question: "¿Tengo que escribirlo todo?",
          answer: [
            "No. Cuéntale a Jot lo que pasó mientras todavía la ayudas a volver a su silla. Toma una foto del frasco en lugar de copiar la etiqueta. Dale el informe de laboratorio en lugar de volver a escribirlo. Lo revisas, tocas Guardar y sigues con tu día.",
          ],
        },
        // Jot reads English, so a reading said in Spanish is saved as a note: the photo comes first here.
        {
          question: "¿Puede leer mi tensiómetro?",
          answer: [
            "En los iPhone más nuevos, sí: toma una foto del tensiómetro, el oxímetro de pulso, el termómetro o la báscula, y Jot completa los números. En cualquier teléfono también puedes decirlo, y Jot lo guarda como una nota.",
          ],
        },
        {
          question: "¿Y si Jot se equivoca?",
          answer: [
            "Tú siempre tienes la última palabra. Jot te muestra lo que entendió, y puedes corregir cualquier cosa con un toque. Nada entra en el diario hasta que lo guardas.",
          ],
        },
        {
          question: "¿Funciona sin conexión?",
          answer: [
            "Sí. Una vez que abriste Caretook, puedes seguir leyendo la cronología y agregando registros y notas sin señal. Funciona sin conexión hasta 3 días seguidos. Todo lo que agregues se sincroniza con el resto de la familia en cuanto vuelvas a tener conexión.",
          ],
        },
        {
          question: "¿Pueden dos personas escribir la misma nota a la vez?",
          answer: [
            "Sí. Las notas y las citas se escriben en conjunto: todos ven aparecer las palabras de los demás, y nada de lo que alguien escribe se pierde, aunque alguien estuviera sin conexión.",
          ],
        },
        {
          question: "¿Pueden aparecer nuestras citas en mi propio calendario?",
          answer: [
            "Sí. Cada uno puede activar un enlace de calendario privado, un enlace iCal estándar al que pueden suscribirse Apple Calendar, Google Calendar y Outlook. Muestra las citas del grupo y las tareas con fecha. También puedes recibir recordatorios por correo antes de cada cita.",
          ],
        },
      ],
    },
    {
      id: "your-data",
      heading: "Tus datos",
      items: [
        {
          question: "¿Podemos sacar nuestros registros?",
          answer: [
            "Sí. Puedes exportar los registros de un grupo de cuidado como un archivo JSON, un formato estándar que otros programas pueden leer, para guardarlo o llevarlo a otro lugar, cuando quieras. Cada uno puede además obtener su propia copia, con su cuenta y todo lo que puede ver, desde Descargar mis datos en Configuración, también como un archivo JSON. Las fotos y los documentos aparecen en una lista en los archivos, pero no se incluyen.",
          ],
        },
        {
          question: "¿Qué pasa con nuestros registros si Caretook cierra?",
          answer: [
            "Puedes descargar los registros de tu grupo de cuidado cuando quieras, así que nunca dependes de nosotros para tener una copia. Si alguna vez tuviéramos que cerrar, te avisaríamos con toda la anticipación posible y te daríamos antes una forma de obtener una copia. Las fotos y los documentos aparecen en una lista en la descarga, pero no se incluyen, así que guarda tus propias copias.",
          ],
        },
        {
          question: "¿Puedo salir de un grupo de cuidado?",
          answer: [
            "Sí, cuando quieras. El grupo desaparece de tu teléfono, y lo que agregaste se queda en la cronología para el resto de la familia.",
          ],
        },
        {
          question: "¿Puedo eliminar mi cuenta y mis datos?",
          answer: [
            "Sí, en cualquier momento, sin pedírnoslo. Cualquier grupo de cuidado en el que solo estés tú se elimina con tu cuenta, y esto no se puede deshacer. En los grupos que compartes, lo que agregaste se queda para la familia, como agregado por “Exmiembro”.",
          ],
        },
        {
          question: "¿Qué pasa con nuestra información si se elimina un grupo de cuidado?",
          answer: [
            "Todo lo que contiene se elimina con él: la cronología, las notas, las mediciones y las membresías. Los teléfonos de los miembros borran su copia la próxima vez que se sincronicen.",
          ],
        },
      ],
    },
  ],
} satisfies Translated<FaqContent>;

/** Every question in Spanish, in page order (for the JSON-LD). */
export const faqItemsEs: FaqItem[] = contentEs.groups.flatMap((g) => g.items);
