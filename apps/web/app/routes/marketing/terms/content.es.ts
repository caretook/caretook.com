import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The terms of use in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). Reviewed: false; a qualified
 * reviewer still checks it against the English, which governs. Section ids
 * stay the English ones; its links go to the Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Términos",
    description:
      "Los términos para usar Caretook: tu cuenta, los registros de tu grupo de cuidado, qué es y qué no es Caretook, y el acceso anticipado.",
  },
  heading: "Términos de uso",
  lastUpdated: "2026-12-31",
  draft: false,
  intro: [
    "Estos términos son el acuerdo entre tú y Caretook cuando usas el sitio web o la app. Cada sección empieza con un resumen breve en palabras sencillas, seguido del texto formal. Si los dos parecen diferir, se aplica el texto formal.",
    "Cómo tratamos tu información está en nuestra [Política de privacidad](/es/privacy) y en nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy).",
  ],
  sections: [
    {
      id: "agreement",
      heading: "El acuerdo",
      summary: "Al usar Caretook, aceptas estos términos. Si no estás de acuerdo, por favor no lo uses.",
      formal: [
        "Estos Términos de uso (los “Términos”) son un acuerdo entre tú e Interrobang Consulting, LLC (“Caretook”, “nosotros”) que rige tu uso del sitio web en caretook.com, la app web de Caretook y cualquier app móvil de Caretook (el “Servicio”). Al crear una cuenta o usar el Servicio, aceptas estos Términos y reconoces nuestra [Política de privacidad](/es/privacy).",
      ],
    },
    {
      id: "not-medical-advice",
      heading: "Caretook no es atención médica",
      summary:
        "Caretook es un lugar para guardar notas y registros. No da consejo médico, no vigila emergencias y no sustituye a un médico. En una emergencia, llama al 911.",
      formal: [
        "El Servicio es una herramienta para llevar registros y coordinar el cuidado. No ofrece consejo, diagnóstico ni tratamiento médico, no es un dispositivo médico y no vigila los registros ni avisa a nadie de problemas de salud. La app marca una lectura que está fuera de lo habitual, con mensajes como “Eso es poco habitual. Revísalo antes de guardar”, y avisa cuando una dosis no coincide con el horario o los límites que anotó tu grupo. Estas marcas y avisos solo comparan lo que se escribió. No son consejo médico, y pueden faltar o estar equivocados.",
        "Pide siempre el consejo de un profesional de salud calificado sobre una afección médica. Nunca dependas del Servicio en una emergencia: llama al 911 o al número de emergencias de tu localidad.",
      ],
    },
    {
      id: "accounts",
      heading: "Tu cuenta",
      summary:
        "Debes tener 13 años o más. Si tienes menos de 18, tu padre, tu madre o tu tutor debe aceptar estos términos por ti. Mantén seguros tus datos de inicio de sesión y avísanos si crees que otra persona usó tu cuenta.",
      formal: [
        "Debes tener al menos 13 años para usar el Servicio. Si tienes menos de 18 años, o todavía no eres mayor de edad donde vives, solo puedes usarlo si tu padre, tu madre o tu tutor legal ha leído estos términos y los acepta en tu nombre. Por ahora, el acceso es por invitación o con un código de acceso. Eres responsable de que la información de tu cuenta sea exacta, de mantener tus credenciales en secreto y de la actividad que ocurra en tu cuenta. Avísanos de inmediato en support@caretook.com si sospechas un uso no autorizado.",
      ],
    },
    {
      id: "care-groups",
      heading: "Grupos de cuidado y consentimiento",
      summary:
        "Un grupo de cuidado guarda información de salud de otra persona. Regístrala y compártela solo con el permiso de esa persona (o de su representante legal), e invita solo a quienes ella querría que la vieran.",
      formal: [
        "Cuando creas un grupo de cuidado, le agregas registros o invitas a alguien, declaras que tienes la autoridad de la persona a la que se cuida, o de su representante legal, para registrar su información y compartirla con los miembros del grupo.",
        "Los propietarios y administradores del grupo de cuidado deciden quién pertenece al grupo y qué rol tiene cada miembro. Solo un propietario puede agregar, cambiar o quitar a otro propietario, o borrar el grupo. Nuestro personal también puede cambiar el rol de un miembro o quitar a un miembro, y cuando lo hace enviamos un correo a los propietarios del grupo. Sin ese correo, puede invitar a un propietario a un grupo que no tiene ninguno, y borrar una cuenta. También puede borrar los registros y las tareas que una persona agregó a grupos compartidos, por ejemplo cuando esa persona nos lo pide. Esos registros pertenecen al grupo, así que, antes de borrarlos a petición de una persona, nos aseguramos de que sepa lo que el grupo perdería, y podemos avisar a los propietarios del grupo, pero la decisión sigue siendo suya (consulta [Cómo borrar tu información](/es/privacy#deletion)). Los miembros con el rol de cuidador o superior pueden agregar, cambiar y borrar la mayoría de los registros de cuidado. Algunas cosas, como cambiar los contactos de emergencia o borrar una etiqueta, son solo para los propietarios, o para los propietarios y administradores. Los ayudantes en vista fácil pueden agregar registros, y cambiar o borrar solo los suyos. Los observadores pueden leer la mayoría de los registros, pero no cambiarlos. Cualquier miembro puede tomar una tarea sin asignar o un rol libre en un evento, y marcar sus propias tareas. Eres responsable de elegir con cuidado a los miembros y sus roles.",
      ],
    },
    {
      id: "your-content",
      heading: "Tu contenido",
      summary:
        "Lo que agregas a un grupo de cuidado pertenece al grupo, y sus propietarios lo cuidan para la familia: no es solo tuyo, ni nuestro. Nos permites guardarlo y mostrarlo solo para que Caretook funcione para el grupo.",
      formal: [
        "El contenido que agregas a un grupo de cuidado pertenece a ese grupo, y los propietarios del grupo lo controlan en nombre del grupo: deciden quién pertenece al grupo, y solo ellos pueden borrar el grupo y todo lo que contiene. Conservas la propiedad de todo lo demás que envías al Servicio, como los datos de tu cuenta. Por todo ello (“Tu contenido”), le otorgas a Caretook una licencia limitada, no exclusiva, de alcance mundial y libre de regalías para alojar, almacenar, copiar, transmitir y mostrar Tu contenido únicamente para prestarte el Servicio a ti y a los miembros de los grupos de cuidado en los que está, incluidos los calendarios y asistentes de IA que esos miembros decidan conectar, y para ningún otro fin. Esta licencia termina cuando Tu contenido se borra del Servicio, salvo por lo que queda un tiempo después: los datos que deja un registro borrado, como su tipo y su hora, hasta que se borre el grupo de cuidado; los documentos y las fotos que se quitaron, durante 30 días; las copias en las copias de seguridad y el historial de nuestra base de datos, hasta 30 días; y las versiones antiguas en nuestro servicio de sincronización, que las elimina con regularidad. [Cómo borrar tu información](/es/privacy#deletion), en nuestra Política de privacidad, dice qué queda.",
        "Los registros de un grupo de cuidado se comparten con los miembros de ese grupo, y otros miembros pueden depender de ellos. Los registros que agregaste se quedan con el grupo si sales de él o borras tu cuenta. Aun así, puedes pedirnos que los borremos, como se describe en [Cómo borrar tu información](/es/privacy#deletion).",
      ],
    },
    {
      id: "acceptable-use",
      heading: "Usar Caretook de forma justa",
      summary:
        "Usa Caretook para cuidar a alguien, no para dañar, espiar ni acosar a nadie, ni para romperlo.",
      formal: [
        "Aceptas no:",
        {
          list: [
            "usar el Servicio para registrar información de una persona sin la autoridad descrita en [Grupos de cuidado y consentimiento](#care-groups);",
            "acosar, amenazar ni dañar a nadie, ni subir contenido ilegal;",
            "intentar acceder a cuentas, grupos de cuidado o datos a los que no tienes autorización;",
            "interferir con el Servicio, sobrecargarlo o aplicarle ingeniería inversa, salvo donde la ley lo permita;",
            "usar medios automatizados para extraer o recopilar datos del Servicio, salvo un calendario o un asistente de IA conectado de la manera que ofrece la app;",
            "revender el Servicio o ofrecerlo a otras personas como un producto comercial.",
          ],
        },
      ],
    },
    {
      id: "early-access",
      heading: "Acceso anticipado",
      summary:
        "Caretook es gratis para las familias, y lo que hoy es gratis seguirá siéndolo. Solo cobraríamos por algo nuevo que cueste más mantener. Todavía se está construyendo, así que las funciones pueden cambiar y a veces puede no estar disponible.",
      formal: [
        "El Servicio es gratuito para las familias, y lo que hoy es gratuito seguirá siéndolo. Solo cobraríamos por algo nuevo que cueste más mantener. Esta es una promesa sobre el precio: el Servicio todavía se está construyendo, y las funciones pueden cambiar, agregarse o quitarse. Si algún día ofrecemos algo de pago, te avisaremos con anticipación y no se te cobrará sin que aceptes pagar.",
        "Gran parte del Servicio funciona sin conexión, hasta 3 días seguidos, y se sincroniza cuando te vuelves a conectar. Algunas cosas, como invitar a personas, necesitan conexión. Cuando dos personas cambian el mismo registro mientras están desconectadas, el último cambio que nos llega puede reemplazar al otro. El texto de las notas y los eventos, en cambio, se combina. Por favor, no dependas de Caretook como la única copia de información importante.",
      ],
    },
    {
      id: "ending",
      heading: "Dejar de usarlo",
      summary:
        "Puedes dejar de usar Caretook y borrar tu cuenta en cualquier momento. Si eres el único propietario de un grupo de cuidado con otros miembros, primero haz propietario a otra persona o borra el grupo. Con tu cuenta se borra cualquier grupo de cuidado en el que solo estés tú, y lo que agregaste a grupos compartidos se queda allí. Podemos cerrar las cuentas que incumplan gravemente estos términos, o si la ley lo exige o dejamos de ofrecer Caretook.",
      formal: [
        "Puedes dejar de usar el Servicio en cualquier momento, y borrar tu cuenta en la app o pedirnos que la borremos, como se describe en la [Política de privacidad](/es/privacy#deletion). Si eres el único propietario de un grupo de cuidado que tiene otros miembros, primero debes hacer propietario a otro miembro o borrar el grupo. Al borrar tu cuenta también se borran los grupos de cuidado en los que solo estás tú. Los registros que agregaste a grupos de cuidado que compartías se quedan con el grupo. Podemos suspender o terminar el acceso al Servicio si incumples de forma sustancial estos Términos, si la ley lo exige o si dejamos de ofrecer el Servicio; en ese caso daremos un aviso razonable cuando podamos y una manera de pedir una copia de tus registros de cuidado.",
      ],
    },
    {
      id: "disclaimers",
      heading: "Exención de garantías",
      summary:
        "Nos esforzamos por que Caretook sea confiable y seguro, pero no podemos prometer que nunca fallará ni se equivocará.",
      formal: [
        "EN LA MEDIDA MÁXIMA QUE PERMITA LA LEY, EL SERVICIO SE OFRECE “TAL CUAL” Y “SEGÚN DISPONIBILIDAD”, SIN GARANTÍAS DE NINGÚN TIPO, EXPRESAS NI IMPLÍCITAS, INCLUIDAS LAS GARANTÍAS DE COMERCIABILIDAD, IDONEIDAD PARA UN FIN DETERMINADO Y NO INFRACCIÓN. NO GARANTIZAMOS QUE EL SERVICIO SEA ININTERRUMPIDO, LIBRE DE ERRORES O SEGURO, NI QUE EL CONTENIDO QUE ESCRIBEN LAS PERSONAS USUARIAS SEA EXACTO.",
      ],
    },
    {
      id: "liability",
      heading: "Límites de responsabilidad",
      summary:
        "Si algo sale mal, nuestra responsabilidad es limitada, en la medida en que la ley lo permita. No respondemos por pérdidas indirectas ni por datos perdidos, y lo máximo que te deberíamos por una reclamación es 100 dólares estadounidenses o lo que nos pagaste en los 12 meses anteriores a ella, lo que sea mayor.",
      formal: [
        "EN LA MEDIDA MÁXIMA QUE PERMITA LA LEY, CARETOOK NO SERÁ RESPONSABLE DE NINGÚN DAÑO INDIRECTO, INCIDENTAL, ESPECIAL, EMERGENTE O PUNITIVO, NI DE NINGUNA PÉRDIDA DE DATOS, QUE SURJA DE TU USO DEL SERVICIO. NUESTRA RESPONSABILIDAD TOTAL POR CUALQUIER RECLAMACIÓN RELACIONADA CON EL SERVICIO NO SUPERARÁ LA MAYOR DE ESTAS CANTIDADES: 100 DÓLARES ESTADOUNIDENSES O LO QUE NOS PAGASTE EN LOS 12 MESES ANTERIORES A QUE SURGIERA LA RECLAMACIÓN. Algunas jurisdicciones no permiten estas limitaciones, por lo que es posible que no se apliquen a ti.",
      ],
    },
    {
      id: "law",
      heading: "Ley aplicable y disputas",
      summary:
        "Estos términos se rigen por las leyes de Carolina del Norte. Si tienes una disputa con nosotros, escríbenos primero para que podamos intentar resolverla. Si no lo logramos, va a los tribunales de Carolina del Norte, no a arbitraje. Conservas los derechos como consumidor a los que no se puede renunciar.",
      formal: [
        "Estos Términos se rigen por las leyes del estado de Carolina del Norte, sin tener en cuenta sus normas sobre conflicto de leyes. Si tienes una disputa con nosotros, aceptas escribirnos primero, a support@caretook.com, para que podamos intentar resolverla juntos. Si no logramos resolverla, la disputa la decidirán los tribunales estatales o federales de Carolina del Norte, y tú y nosotros aceptamos la autoridad de esos tribunales. Estos Términos no exigen arbitraje. Nada en estos Términos limita los derechos que tengas conforme a las leyes de protección del consumidor a los que no se puede renunciar.",
      ],
    },
    {
      id: "changes",
      heading: "Cambios a estos términos",
      summary:
        "Si cambiamos estos términos, actualizaremos la fecha que aparece al principio. Antes de que un cambio importante entre en vigor, publicaremos un aviso en la app. Un cambio que necesite tu aceptación no se aplica a ti hasta que lo aceptes.",
      formal: [
        "Podemos actualizar estos Términos. La fecha de “última actualización” indica cuándo cambiaron por última vez. Antes de que un cambio importante entre en vigor, publicaremos un aviso en la app. Si un cambio necesita tu aceptación, no se aplica a ti antes de que lo aceptes, y usar el Servicio no cuenta como aceptarlo.",
      ],
    },
    {
      id: "contact",
      heading: "Contáctanos",
      summary: "Preguntas sobre estos términos: support@caretook.com, o nuestra página de contacto.",
      formal: [
        "Interrobang Consulting, LLC. Para ayuda con Caretook: support@caretook.com. Para privacidad: privacy@caretook.com. También puedes comunicarte con nosotros por la [página de contacto](/es/contact).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
