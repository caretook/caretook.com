import type { Translated } from "../sections/types";
import type { FaqContent } from "./content";

import { PRICE_PROMISE_ES } from "../site/price";

/**
 * The FAQ in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. Privacy,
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

  groups: [
    {
      id: "getting-started",
      heading: "Cómo empezar",
      items: [
        {
          question: "¿Cuánto cuesta Caretook?",
          answer: [PRICE_PROMISE_ES],
        },
        {
          question: "¿Cómo entro?",
          answer: [
            "Caretook es solo por invitación mientras lo construimos con las primeras familias. Únete a la lista de espera y te avisaremos cuando haya lugar para la tuya. Si alguien te dio un código de acceso, o un familiar te invitó, puedes empezar de inmediato.",
          ],
        },
        {
          question: "¿Para quién es Caretook?",
          answer: [
            "Para familias y amistades que cuidan a alguien juntas: hijos adultos que cuidan a un padre o una madre, parejas, hermanos y cualquier otra persona que ayude. Está hecho para quienes cuidan, no para clínicas ni agencias.",
          ],
        },
        {
          question: "¿Sirve Caretook para alguien que no usa apps?",
          answer: [
            "Sí. El modo fácil mantiene la app sencilla para quien no se lleva bien con ellas. Y para quien prefiere no usar una, cualquier miembro puede imprimir una libreta de cuidado: el perfil, los medicamentos, una hoja semanal de dosis para marcar a mano, contactos y tareas.",
            "Si un propietario activa los asistentes y un miembro conecta su propio Claude o ChatGPT, este puede leer la foto de una hoja semanal de medicamentos ya llenada y registrar esas dosis en Caretook, agregando solo lo que aún no está. Lo que lee va al proveedor de IA que ese miembro eligió.",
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
            "El personal de Caretook no revisa tu información de cuidado. Si el equipo de soporte alguna vez necesita mirar algo para ayudarte, solo lo hará con tu permiso, y quedará registrado.",
          ],
        },
        {
          question: "¿Cuál es la diferencia entre un observador y un ayudante?",
          answer: [
            "Los ayudantes pueden agregar, editar y eliminar registros y escribir notas. Los observadores pueden seguir la cronología, los medicamentos y el Planificador, pero no cambiarlos, salvo marcar una tarea que les asignaron, lo que le viene bien a un pariente que quiere estar al tanto. Un observador no ve el teléfono, la dirección ni el seguro de la persona a tu cuidado.",
            "Los propietarios y administradores también gestionan el grupo: le cambian el nombre, actualizan el perfil de la persona a su cuidado, cambian roles y quitan miembros.",
          ],
        },
        {
          question: "¿Quién decide a quién se invita?",
          answer: [
            "La persona a tu cuidado va primero. Te pedimos que invites solo a quienes ella acepte compartir. Los propietarios y administradores envían las invitaciones y pueden quitar a alguien en cualquier momento.",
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
          question: "¿Puedo conectar mi propio asistente de IA, como Claude o ChatGPT?",
          answer: [
            "Sí, si un propietario de tu grupo de cuidado lo activó (está desactivado hasta que lo haga). Al conectarlo, lo que puedes ver en ese grupo va al proveedor de IA que elegiste, bajo los términos de ese proveedor. Los datos de contacto de los miembros y de la persona a su cuidado nunca se envían, y no guardamos registro de lo que leyó el asistente, solo de que lo conectaste y de cuándo se usó por última vez.",
            "Puedes desconectarlo en Configuración, en Dispositivos, y un propietario puede desactivarlo para todo el grupo.",
          ],
        },
        {
          question: "¿Venden nuestros datos o muestran anuncios?",
          answer: [
            "No. Nunca mostramos anuncios, nunca vendemos ni alquilamos tu información, y ninguna herramienta de publicidad o analítica puede ver tus datos de cuidado.",
            "Caretook no usa IA con tu información hoy. Si agregamos funciones de IA propias, solo usaremos proveedores de IA que no conserven tus datos ni entrenen con ellos.",
          ],
        },
      ],
    },
    {
      id: "using-caretook",
      heading: "Cómo usar Caretook",
      items: [
        {
          question: "¿Funciona sin conexión?",
          answer: [
            "Sí. Una vez que abriste Caretook, puedes seguir leyendo la cronología y agregando registros y notas sin señal. Todo lo que agregues se sincroniza con el resto de la familia en cuanto vuelvas a tener conexión.",
          ],
        },
        {
          question: "¿Pueden dos personas escribir la misma nota a la vez?",
          answer: [
            "Sí. Las notas y los eventos se escriben en conjunto: todos ven aparecer las palabras de los demás, y nada de lo que alguien escribe se pierde, aunque alguien estuviera sin conexión.",
          ],
        },
      ],
    },
    {
      id: "your-data",
      heading: "Tus datos",
      items: [
        {
          question: "¿Cómo salgo de un grupo de cuidado?",
          answer: [
            "Abre la configuración del grupo, ve a Miembros y elige Salir en tu propia fila. El grupo desaparece de tu teléfono. Lo que agregaste se queda en la cronología del grupo para el resto de la familia.",
          ],
        },
        {
          question: "¿Cómo elimino mis datos?",
          answer: [
            "Puedes eliminar tu cuenta directamente, en cualquier momento en que tengas conexión: abre Configuración, ve a Cuenta y elige Eliminar cuenta. Cualquier grupo de cuidado en el que solo estés tú se elimina con ella. Esto no se puede deshacer.",
            'En los grupos de cuidado que compartes, los registros que agregaste se quedan para los demás miembros, con la leyenda "Exmiembro". Si un grupo compartido no tiene más propietarios que tú, primero haz propietaria a otra persona o elimina el grupo.',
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
export const faqItemsEs = contentEs.groups.flatMap((g) => g.items);
