import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The terms of use in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false, and a
 * qualified reviewer checks it against the English, which governs. Section ids
 * stay the English ones; its links go to the Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Términos",
    description:
      "Los términos para usar Caretook: tu cuenta, los registros de tu grupo de cuidado, qué es y qué no es Caretook, y el acceso anticipado.",
  },
  heading: "Términos de uso",
  lastUpdated: "2026-12-11",
  draft: true,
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
        "Estos Términos de uso (los “Términos”) son un acuerdo entre tú y [Nombre legal de la empresa] (“Caretook”, “nosotros”) que rige tu uso del sitio web en caretook.com, la app web de Caretook y cualquier app móvil de Caretook (el “Servicio”). Al crear una cuenta o usar el Servicio, aceptas estos Términos y reconoces nuestra [Política de privacidad](/es/privacy).",
      ],
    },
    {
      id: "not-medical-advice",
      heading: "Caretook no es atención médica",
      summary:
        "Caretook es un lugar para guardar notas y registros. No da consejo médico, no vigila emergencias y no sustituye a un médico. En una emergencia, llama al 911.",
      formal: [
        "El Servicio es una herramienta para llevar registros y coordinar el cuidado. No ofrece consejo, diagnóstico ni tratamiento médico, no es un dispositivo médico y no vigila los registros ni avisa a nadie de problemas de salud. Mensajes como “Eso es inusual. Revísalo de nuevo” solo comprueban que un valor se haya escrito bien.",
        "Pide siempre el consejo de un profesional de salud calificado sobre una afección médica. Nunca dependas del Servicio en una emergencia: llama al 911 o al número de emergencias de tu localidad.",
      ],
    },
    {
      id: "accounts",
      heading: "Tu cuenta",
      summary:
        "Debes tener 18 años o más. Mantén seguros tus datos de inicio de sesión y avísanos si crees que otra persona usó tu cuenta.",
      formal: [
        "Debes tener al menos 18 años y poder celebrar un contrato vinculante para usar el Servicio. Por ahora, el acceso es por invitación o con un código de acceso. Eres responsable de que la información de tu cuenta sea exacta, de mantener tus credenciales en secreto y de la actividad que ocurra en tu cuenta. Avísanos de inmediato en [correo de soporte] si sospechas un uso no autorizado.",
      ],
    },
    {
      id: "care-groups",
      heading: "Grupos de cuidado y consentimiento",
      summary:
        "Un grupo de cuidado guarda información de salud de otra persona. Regístrala y compártela solo con el permiso de esa persona (o de su representante legal), e invita solo a quienes ella querría que la vieran.",
      formal: [
        "Cuando creas un grupo de cuidado, le agregas registros o invitas a alguien, declaras que tienes la autoridad de la persona a la que se cuida, o de su representante legal, para registrar su información y compartirla con los miembros del grupo.",
        "Los propietarios y administradores del grupo de cuidado deciden quién pertenece al grupo y qué rol tiene cada miembro. Los miembros con el rol de cuidador o superior pueden agregar, cambiar y borrar registros. Los observadores pueden leerlos, pero no cambiarlos. Eres responsable de elegir con cuidado a los miembros y sus roles.",
      ],
    },
    {
      id: "your-content",
      heading: "Tu contenido",
      summary:
        "Lo que escriben tú y tu familia les pertenece. Nos permites guardarlo y mostrarlo solo para que Caretook funcione para tu grupo de cuidado.",
      formal: [
        "Conservas la propiedad del contenido que envías al Servicio (“Tu contenido”). Le otorgas a Caretook una licencia limitada, no exclusiva, de alcance mundial y libre de regalías para alojar, almacenar, copiar, transmitir y mostrar Tu contenido únicamente para prestarte el Servicio a ti y a los miembros de los grupos de cuidado con los que lo compartes, y para ningún otro fin. Esta licencia termina cuando Tu contenido se borra del Servicio, salvo por las copias en las copias de seguridad, que se borran según nuestro calendario habitual.",
        "Los registros de un grupo de cuidado se comparten con los miembros de ese grupo, y otros miembros pueden depender de ellos. Los registros que agregaste se quedan con el grupo si sales de él.",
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
            "usar medios automatizados para extraer o recopilar datos del Servicio;",
            "revender el Servicio o ofrecerlo a otras personas como un producto comercial.",
          ],
        },
      ],
    },
    {
      id: "early-access",
      heading: "Acceso anticipado",
      summary:
        "Caretook es gratis para las familias y seguirá siendo gratis. Agreguemos lo que agreguemos más adelante, las familias que se unen ahora conservan todo lo que tienen. Todavía se está construyendo, así que las funciones pueden cambiar y a veces puede no estar disponible.",
      formal: [
        "El Servicio es gratuito para las familias y seguirá siendo gratuito. Agreguemos lo que agreguemos más adelante, las familias que se unen ahora conservan todo lo que tienen, sin costo. Esta es una promesa sobre el precio: el Servicio todavía se está construyendo, y las funciones pueden cambiar, agregarse o quitarse. Si algún día ofrecemos algo de pago, te avisaremos con anticipación y no se te cobrará sin que aceptes pagar.",
        "El Servicio funciona sin conexión y se sincroniza cuando te vuelves a conectar. Cuando dos personas cambian el mismo registro mientras están desconectadas, el cambio más reciente puede reemplazar al otro. Por favor, no dependas de Caretook como la única copia de información importante.",
      ],
    },
    {
      id: "ending",
      heading: "Dejar de usarlo",
      summary:
        "Puedes dejar de usar Caretook y borrar tu cuenta en cualquier momento. Si eres el único propietario de un grupo de cuidado con otros miembros, primero haz propietario a otra persona o borra el grupo. Podemos cerrar las cuentas que incumplan estos términos.",
      formal: [
        "Puedes dejar de usar el Servicio en cualquier momento, y borrar tu cuenta en la app o pedirnos que la borremos, como se describe en la [Política de privacidad](/es/privacy#deletion). Podemos suspender o terminar el acceso al Servicio si incumples de forma sustancial estos Términos, si la ley lo exige o si dejamos de ofrecer el Servicio; en ese caso daremos un aviso razonable cuando podamos y una manera de pedir una copia de tus registros de cuidado.",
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
        "Si algo sale mal, nuestra responsabilidad es limitada, en la medida en que la ley lo permita.",
      formal: [
        "EN LA MEDIDA MÁXIMA QUE PERMITA LA LEY, CARETOOK NO SERÁ RESPONSABLE DE NINGÚN DAÑO INDIRECTO, INCIDENTAL, ESPECIAL, EMERGENTE O PUNITIVO, NI DE NINGUNA PÉRDIDA DE DATOS, QUE SURJA DE TU USO DEL SERVICIO. NUESTRA RESPONSABILIDAD TOTAL POR CUALQUIER RECLAMACIÓN RELACIONADA CON EL SERVICIO NO SUPERARÁ [límite de responsabilidad]. Algunas jurisdicciones no permiten estas limitaciones, por lo que es posible que no se apliquen a ti.",
      ],
    },
    {
      id: "law",
      heading: "Ley aplicable y disputas",
      summary:
        "Estos términos se rigen por las leyes de [estado aplicable]. [Proceso de disputas por decidir.]",
      formal: [
        "Estos Términos se rigen por las leyes de [estado aplicable], sin tener en cuenta sus normas sobre conflicto de leyes. [Resolución de disputas, sede y cualquier término de arbitraje: por redactar en la revisión legal.] Nada en estos Términos limita los derechos que tengas conforme a las leyes de protección del consumidor a los que no se puede renunciar.",
      ],
    },
    {
      id: "changes",
      heading: "Cambios a estos términos",
      summary:
        "Si cambiamos estos términos, actualizaremos la fecha que aparece al principio y te avisaremos antes de los cambios importantes.",
      formal: [
        "Podemos actualizar estos Términos. La fecha de “última actualización” indica cuándo cambiaron por última vez. Te avisaremos de los cambios importantes en el Servicio o por correo electrónico antes de que entren en vigor. Seguir usando el Servicio después de que un cambio entre en vigor significa que aceptas los Términos actualizados.",
      ],
    },
    {
      id: "contact",
      heading: "Contáctanos",
      summary: "Preguntas sobre estos términos: [correo de soporte], o nuestra página de contacto.",
      formal: [
        "[Nombre legal de la empresa], [dirección postal]. Correo electrónico: [correo de soporte]. También puedes comunicarte con nosotros por la [página de contacto](/es/contact).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
