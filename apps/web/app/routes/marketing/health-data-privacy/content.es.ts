import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The consumer health data privacy notice in Spanish (neutral Latin American,
 * "tú"; the glossary in `packages/data/src/i18n/GLOSSARY.md`). A draft:
 * reviewed: false, and a qualified reviewer checks it against the English,
 * which governs. Section ids stay the English ones; its links go to the
 * Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Aviso sobre datos de salud del consumidor",
    description:
      "Qué datos de salud del consumidor recopila Caretook, para qué, con quién se comparten y cómo ejercer tus derechos según la ley My Health My Data Act de Washington.",
  },
  heading: "Aviso de privacidad sobre datos de salud del consumidor",
  lastUpdated: "2026-12-11",
  draft: true,
  intro: [
    "Caretook está hecho para guardar información de salud de alguien a quien cuidas. La ley My Health My Data Act de Washington, y leyes similares de otros estados, dan a las personas derechos específicos sobre ese tipo de información. Este aviso explica cómo funcionan esos derechos en Caretook.",
    "Complementa nuestra [Política de privacidad](/es/privacy), que cubre todo lo demás. Aplicamos este aviso a todas las personas que usan Caretook, vivan donde vivan.",
  ],
  sections: [
    {
      id: "what-it-covers",
      heading: "Qué cubre este aviso",
      summary:
        "Los “datos de salud del consumidor” son información que identifica a una persona y trata de su salud física o mental. En Caretook, eso es la mayor parte de lo que registra un grupo de cuidado.",
      formal: [
        "Este aviso se aplica a los “datos de salud del consumidor” según se definen en la ley My Health My Data Act de Washington (RCW 19.373) y leyes similares: información personal vinculada o razonablemente vinculable a un consumidor y que identifica su estado de salud física o mental pasado, presente o futuro. Se aplica a [Nombre legal de la empresa] (“Caretook”, “nosotros”).",
        "En un grupo de cuidado, los datos de salud del consumidor suelen ser de la persona a la que se cuida, y los escriben familiares u otros cuidadores del grupo.",
      ],
    },
    {
      id: "data-we-collect",
      heading: "Los datos de salud que recopilamos",
      summary:
        "Lo que tu grupo de cuidado anota: síntomas, signos vitales, notas del día, eventos como visitas o caídas, y los profesionales de salud que incluyes.",
      formal: [
        "Categorías de datos de salud del consumidor que recopilamos:",
        {
          list: [
            "Los síntomas y su gravedad, según los describen los cuidadores.",
            "Los signos vitales y las medidas corporales: presión arterial, frecuencia cardíaca, temperatura, saturación de oxígeno, frecuencia respiratoria, peso, glucosa en sangre, evacuaciones intestinales, diuresis y sueño.",
            "Notas y eventos sobre la salud y el cuidado, como notas diarias, citas, visitas y caídas, incluido el texto libre que se escribe en ellos.",
            "Información sobre profesionales de salud, como médicos, consultorios y farmacias, y notas sobre ellos.",
            "El perfil de la persona a la que se cuida (nombre, nombre preferido y fecha de nacimiento), y el hecho de que una persona recibe cuidados.",
            "Información de salud deducida de lo anterior solo en la forma en que se le muestra a tu grupo de cuidado (por ejemplo, las últimas lecturas). No creamos deducciones de salud para ningún otro fin.",
          ],
        },
      ],
    },
    {
      id: "sources",
      heading: "De dónde proviene",
      summary:
        "De ti y de los demás miembros de tu grupo de cuidado. No compramos datos de salud ni los recibimos de nadie más.",
      formal: [
        "Recopilamos los datos de salud del consumidor directamente de las personas usuarias que los escriben: tú y los demás miembros de tu grupo de cuidado. No obtenemos datos de salud del consumidor de corredores de datos, anunciantes ni otros terceros.",
      ],
    },
    {
      id: "why",
      heading: "Por qué los recopilamos y usamos",
      summary:
        "Solo para dar a tu grupo de cuidado el servicio que pidió: guardar, mostrar y sincronizar sus registros, y mantenerlos seguros.",
      formal: [
        "Recopilamos y usamos los datos de salud del consumidor solo con consentimiento, o según sea necesario para prestar el Servicio que pediste, con estos fines:",
        {
          list: [
            "almacenar los registros de cuidado y mostrarlos a los miembros del grupo de cuidado al que pertenecen;",
            "sincronizar los registros entre los dispositivos de los miembros, también para el uso sin conexión;",
            "proteger el Servicio, prevenir el fraude y los abusos, y responder a incidentes de seguridad;",
            "cumplir la ley.",
          ],
        },
        "No usamos los datos de salud del consumidor para publicidad, y ninguna herramienta de publicidad o de analítica tiene acceso a ellos.",
      ],
    },
    {
      id: "sharing",
      heading: "Con quién los compartimos",
      summary:
        "Con los miembros de tu grupo de cuidado y con los proveedores de servicios que hacen funcionar Caretook por nosotros. Nunca vendemos datos de salud.",
      formal: [
        "Categorías de destinatarios con quienes compartimos datos de salud del consumidor:",
        {
          list: [
            "Los miembros del grupo de cuidado al que pertenecen los datos, según su rol, con consentimiento (consulta [Consentimiento](#consent)).",
            "Los encargados del tratamiento que alojan, almacenan, sincronizan o respaldan el Servicio en nuestro nombre, bajo contratos que limitan su uso a prestarnos servicios: [lista de encargados del tratamiento].",
            "Las autoridades del gobierno, cuando la ley lo exija (por ejemplo, una orden judicial válida).",
          ],
        },
        "No tenemos filiales que reciban datos de salud del consumidor. [Revisión: confirmar.] No vendemos datos de salud del consumidor y no usamos geovallas alrededor de centros de atención médica.",
      ],
    },
    {
      id: "own-assistant",
      heading: "Cómo conectar tu propio asistente de IA",
      summary:
        "Si conectas un asistente de IA que ya usas, los datos de salud que puedes ver en los grupos de cuidado a los que lo conectes llegan al proveedor que elegiste, bajo sus términos. Se dejan fuera los datos personales de contacto (de los miembros, de la persona a la que se cuida y de los contactos de emergencia). Está desactivado hasta que un propietario del grupo lo active, y puedes desconectarlo de cualquier grupo en Configuración, Dispositivos.",
      formal: [
        "Un miembro de un grupo de cuidado puede decidir conectar un asistente de IA (por ejemplo, Claude o ChatGPT) a uno o más de sus grupos de cuidado, pero solo a un grupo cuyo propietario lo haya activado; está desactivado de forma predeterminada. Una vez conectado, el asistente puede leer los datos de salud del consumidor de cada grupo conectado que el miembro puede ver y, si el miembro lo permite, agregar registros y tareas. No enviamos datos personales de contacto: los de los miembros, de la persona a la que se cuida ni de los contactos de emergencia (sí se pueden enviar el teléfono, la dirección y el sitio web comerciales de un profesional de salud). Los datos van al proveedor de IA que eligió el miembro, bajo los términos de ese proveedor, no los nuestros. Antes de conectar, el miembro lo acepta en una declaración aparte, y conservamos un registro de ese consentimiento, de la conexión con cada grupo y de cuándo se usó por última vez. No conservamos un registro de lo que leyó el asistente.",
        "Puedes retirar tu consentimiento desconectando el asistente en Configuración, Dispositivos; los propietarios y administradores de un grupo pueden desconectar el asistente de cualquier miembro, y un propietario puede desactivar la función para todo el grupo. Desconectar de un grupo deja el asistente conectado a los demás grupos del miembro. Esto detiene el acceso futuro, pero no borra lo que el proveedor ya recibió: para eso usa los controles del propio proveedor. Consulta [Consentimiento](#consent) y nuestra [Política de privacidad](/es/privacy#own-assistant).",
      ],
    },
    {
      id: "security",
      heading: "Cómo los protegemos",
      summary:
        "Los datos de salud se cifran en tránsito y donde se almacenan. El personal de Caretook no navega por tu información de cuidado. Solo la vemos cuando nos pides ayuda y hace falta verla para dártela, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado tu información.",
      formal: [
        "Ciframos los datos de salud del consumidor en tránsito y en reposo, y verificamos el acceso en nuestros servidores en cada lectura y en cada cambio, de modo que cada miembro reciba solo lo que su rol permite. El personal de Caretook no navega por los registros de cuidado. Solo los vemos cuando alguien nos pide ayuda y hace falta verlos para darla, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado información. Nuestras reglas nos exigen registrar ese acceso y avisar después a los propietarios del grupo de cuidado. Hay más detalles en la [Política de privacidad](/es/privacy#security).",
      ],
    },
    {
      id: "consent",
      heading: "Consentimiento",
      summary:
        "Preguntamos antes de recopilar datos de salud más allá de lo que el servicio necesita, y antes de compartirlos con alguien nuevo. Puedes retirar tu consentimiento en cualquier momento.",
      formal: [
        "Recopilamos los datos de salud del consumidor con tu consentimiento, o cuando la recopilación es necesaria para prestar el Servicio que pediste. Compartir datos con un miembro nuevo de un grupo de cuidado se hace mediante una invitación, y a la persona que se une se le pide que acepte cómo se comparte la información del grupo antes de poder verla. Pediremos un consentimiento aparte antes de compartir datos de salud del consumidor para cualquier fin distinto de prestar el Servicio.",
        "Puedes retirar tu consentimiento en cualquier momento saliendo de un grupo de cuidado, quitando a miembros (si tu rol lo permite) o escribiendo a [correo de privacidad]. Retirar tu consentimiento puede significar que ya no podamos prestarte algunas partes del Servicio.",
      ],
    },
    {
      id: "your-rights",
      heading: "Tus derechos",
      summary:
        "Puedes preguntar si tenemos tus datos de salud y verlos, saber con quién se han compartido, pedir que se borren y retirar tu consentimiento. No te trataremos de manera distinta por preguntar.",
      formal: [
        "Tienes derecho a:",
        {
          list: [
            "confirmar si recopilamos, compartimos o vendemos tus datos de salud del consumidor, y acceder a esos datos;",
            "recibir una lista de todos los terceros y filiales con quienes los hemos compartido o vendido, y un correo electrónico activo u otro medio de contacto de cada uno;",
            "retirar tu consentimiento para que los recopilemos y compartamos;",
            "pedir que se borren. Puedes borrar tu cuenta directamente en la app (Configuración, Cuenta). Los registros que agregaste a un grupo de cuidado compartido se quedan con ese grupo, a menos que nos pidas borrarlos también. Si eres el único propietario de un grupo de cuidado con otros miembros, primero haz propietario a otro miembro o borra el grupo. También puedes pedirnos que borremos tus datos (consulta [Cómo hacer una solicitud](#requests)); los borraremos de nuestros registros, incluidos los archivos y las copias de seguridad (en un plazo de [período de conservación de las copias de seguridad]), y les pediremos a nuestros encargados del tratamiento que también los borren;",
            "que no se te discrimine por ejercer estos derechos.",
          ],
        },
      ],
    },
    {
      id: "requests",
      heading: "Cómo hacer una solicitud",
      summary:
        "Escribe a [correo de privacidad] o usa nuestra página de contacto. Comprobaremos que eres tú y responderemos en un plazo de 45 días.",
      formal: [
        "Envía tus solicitudes a [correo de privacidad] o por la [página de contacto](/es/contact) (elige el tema de privacidad). También puedes usar un agente autorizado. Verificaremos tu identidad con la información asociada a tu cuenta y responderemos en un plazo de 45 días desde que recibamos tu solicitud. Si necesitamos más tiempo (hasta 45 días adicionales), te diremos por qué. Las solicitudes son gratuitas hasta dos veces al año.",
        "Como los registros de un grupo de cuidado describen a la persona a la que se cuida, las solicitudes sobre esos registros pueden venir de esa persona, de su representante legal o del propietario del grupo de cuidado. [Revisión: cómo se verifican las solicitudes sobre los datos de una persona a la que se cuida y quién puede hacerlas.]",
      ],
    },
    {
      id: "appeals",
      heading: "Apelaciones",
      summary:
        "Si rechazamos tu solicitud, puedes pedirnos que la revisemos de nuevo. Si aun así no estás conforme, puedes presentar una queja ante la fiscalía general de tu estado.",
      formal: [
        "Si decidimos no atender tu solicitud, te explicaremos por qué y cómo apelar. Para apelar, responde a nuestra decisión o escribe a [correo de privacidad] con “Apelación” en el asunto. Responderemos por escrito en un plazo de 45 días y explicaremos cualquier medida que se tome. Si se rechaza tu apelación, puedes comunicarte con la Fiscalía General del Estado de Washington en www.atg.wa.gov/file-complaint, o con la fiscalía general de tu estado.",
      ],
    },
    {
      id: "contact",
      heading: "Contáctanos",
      summary: "Preguntas sobre este aviso: [correo de privacidad], o nuestra página de contacto.",
      formal: [
        "[Nombre legal de la empresa], [dirección postal]. Correo electrónico: [correo de privacidad]. También puedes comunicarte con nosotros por la [página de contacto](/es/contact).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
