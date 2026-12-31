import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * How to delete an account, in Spanish (neutral Latin American, "tú"; the
 * glossary in `packages/data/src/i18n/GLOSSARY.md`). Reviewed: false.
 * It says what the English one says, no more, in the Spanish privacy policy's
 * words; the steps use the Spanish app's labels. Its links go to the Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Eliminar tu cuenta",
    description:
      "Cómo eliminar tu cuenta de Caretook, en la app o pidiéndonoslo, qué se borra con ella, qué se queda y durante cuánto tiempo.",
  },
  heading: "Eliminar tu cuenta",
  lastUpdated: "2026-12-30",
  draft: false,
  intro: [],
  sections: [
    {
      id: "delete-it-yourself",
      heading: "Elimínala directamente",
      formal: [
        {
          steps: [
            "Inicia sesión en Caretook, en la app o en un navegador en caretook.com.",
            "Abre Configuración y luego Cuenta.",
            "Abre Datos.",
            "En “Eliminar mi cuenta”, elige “Eliminar cuenta”.",
            "Escribe el correo electrónico de tu cuenta y elige “Eliminar cuenta” otra vez.",
          ],
        },
        "Esto no se puede deshacer.",
        { subheading: "Qué puede impedirlo" },
        {
          list: [
            "Necesitas tener conexión.",
            "Si eres el único propietario de un grupo de cuidado que tiene otros miembros, primero haz propietario a otro miembro o elimina el grupo.",
          ],
        },
      ],
    },
    {
      id: "ask-us",
      heading: "Pídenos que lo hagamos",
      formal: [
        "Si no puedes entrar en la app, o prefieres no hacerlo por tu cuenta, escribe a [privacy@caretook.com](mailto:privacy@caretook.com) o usa la [página de contacto](/es/contact).",
        "Verificaremos tu solicitud, responderemos en un plazo de 45 días y te confirmaremos cuando el borrado esté hecho. Si eres el único propietario de un grupo de cuidado que tiene otros miembros, también en este caso hay que resolver eso primero.",
      ],
    },
    {
      id: "what-goes-and-stays",
      heading: "Qué se borra, qué se queda y durante cuánto tiempo",
      formal: [
        { subheading: "Lo que se borra" },
        {
          list: [
            "Tu acceso y tus datos de contacto, también los que los grupos de cuidado tienen para ti.",
            "Los grupos de cuidado en los que solo estás tú, con todos sus registros.",
            "Las invitaciones que recibiste y tus solicitudes para unirte a un grupo.",
            "Los mensajes de contacto enviados desde la dirección de correo exacta de tu cuenta, y los informes de problemas que enviaste, con la imagen si la hay.",
            "El calendario que creamos en tu cuenta de Google, si todavía hay una conectada.",
            "Tus teléfonos, tu correo electrónico y tu dirección en un contacto que un grupo de cuidado había guardado para ti. Se quedan el nombre, la relación y las notas que escribió el grupo.",
          ],
        },
        { subheading: "Lo que se queda" },
        {
          list: [
            "Los registros y otros datos que agregaste a grupos de cuidado que compartías. Pertenecen al grupo y aparecen como agregados por “Exmiembro”. Puedes pedirnos que borremos los registros y las tareas que agregaste.",
            "Tu nombre donde alguien lo escribió o te mencionó con una @, y en las tareas que seguían asignadas a ti cuando saliste de un grupo o te quitaron de él.",
            "La constancia de lo que aceptaste, sin tu nombre ni tu correo electrónico.",
            "Si un correo a tu dirección fue rechazado o se denunció como spam, un registro de la dirección, para no volver a escribirle.",
            "Nuestro registro de las acciones del personal, que puede incluir un correo electrónico.",
            "La copia de cualquier mensaje que nos enviaste que esté en nuestro buzón de ayuda, hasta que la borremos allí.",
          ],
        },
        { subheading: "Cuánto duran las copias" },
        {
          list: [
            "Las copias de seguridad y el historial de nuestra base de datos: hasta 30 días.",
            "Los correos que te enviamos: 30 días, y hasta una semana más en las copias de seguridad de nuestro proveedor de correo.",
            "Los documentos y las fotos de un grupo de cuidado borrado: desaparecen en unos días.",
            "Los dispositivos de otros miembros: hasta la próxima vez que se sincronizan.",
          ],
        },
        "No podemos llegar a lo que alguien descargó o imprimió, ni a lo que una app de calendario o un asistente de IA ya recibió. Podemos conservar información limitada cuando la ley lo exija, y te avisaremos si lo hacemos.",
        "El texto completo está en nuestra [Política de privacidad](/es/privacy#deletion).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
