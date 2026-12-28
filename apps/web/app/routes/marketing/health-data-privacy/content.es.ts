import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The consumer health data privacy notice in Spanish (neutral Latin American,
 * "tú"; the glossary in `packages/data/src/i18n/GLOSSARY.md`). Reviewed:
 * false; a qualified reviewer still checks it against the English,
 * which governs. It says what the English one says, no more, in the words of
 * the Spanish privacy policy. Section ids stay the English ones; its links go
 * to the Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Aviso sobre datos de salud del consumidor",
    description:
      "Qué datos de salud del consumidor recopila Caretook, para qué, con quién se comparten y cómo ejercer tus derechos según la ley My Health My Data Act de Washington.",
  },
  heading: "Aviso de privacidad sobre datos de salud del consumidor",
  lastUpdated: "2026-12-27",
  draft: false,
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
        "Este aviso se aplica a los “datos de salud del consumidor” según se definen en la ley My Health My Data Act de Washington (RCW 19.373) y leyes similares: información personal vinculada o razonablemente vinculable a un consumidor y que identifica su estado de salud física o mental pasado, presente o futuro. Se aplica a Interrobang Consulting, LLC (“Caretook”, “nosotros”).",
        "En un grupo de cuidado, los datos de salud del consumidor suelen ser de la persona a la que se cuida, y los escriben los miembros del grupo.",
      ],
    },
    {
      id: "data-we-collect",
      heading: "Los datos de salud que recopilamos",
      summary:
        "Lo que tu grupo de cuidado registra sobre la persona a la que cuidas: su perfil, síntomas, signos vitales, afecciones, alergias, medicamentos, notas, eventos, tareas, documentos y fotos, dónde se la cuida, y sus contactos.",
      formal: [
        "Categorías de datos de salud del consumidor que recopilamos, junto con quién agregó o cambió cada registro, y cuándo:",
        {
          list: [
            "El perfil de la persona a la que se cuida, y el hecho de que recibe cuidados: nombre, nombre preferido, fecha de nacimiento, pronombres, idioma, zona horaria, tipo de sangre, indicaciones de reanimación (lo que desea en una emergencia), notas para quienes ayudan y rutina diaria; sus teléfonos, correo electrónico y dirección; y sus planes de seguro.",
            "Las alergias y las afecciones médicas, o que no se conoce ninguna.",
            "Los medicamentos, sus horarios y las dosis que registra tu grupo.",
            "Los síntomas y su gravedad, según los describen los miembros del grupo.",
            "Los signos vitales y las medidas corporales: presión arterial, frecuencia cardíaca, temperatura, saturación de oxígeno, frecuencia respiratoria, peso, glucosa en sangre, evacuaciones intestinales, diuresis y sueño.",
            "Notas y eventos sobre la salud y el cuidado, como notas diarias, citas, visitas y caídas, incluido el texto libre que se escribe en ellos.",
            "Las tareas, y las etiquetas que se ponen en cualquiera de estos registros.",
            "Los períodos de cuidado: dónde se cuidó a la persona, por ejemplo en casa, en un hospital o en un hogar de ancianos, y cuándo.",
            "Los documentos y las fotos, como una identificación, una tarjeta del seguro, una directiva médica o una foto en un registro, y el texto leído de los que se ponen en Jot o se agregan como Papeles médicos.",
            "Información sobre los contactos que guarda un grupo, como médicos, consultorios, farmacias, familiares, amigos y vecinos: nombres, especialidades o relación, teléfonos, correos electrónicos, direcciones, sitios web y notas sobre ellos.",
            "Las personas cercanas a la persona a la que se cuida: los miembros del grupo, con los datos de contacto que agregan sobre sí mismos, los que su grupo pone para ellos, y la relación que tienen con esa persona, y el nombre, la relación y el teléfono de los contactos de emergencia de fuera del grupo, que quizá no tengan una cuenta.",
            "Lo que la app deduce de estos registros, solo para mostrárselo a tu grupo de cuidado, enviar recordatorios a sus miembros o responder a un asistente de IA que conecte un miembro: por ejemplo, las últimas lecturas, una lectura fuera del rango típico o una dosis que toca dar. No creamos deducciones de salud para ningún otro fin.",
            "Lo que nos cuentas sobre la salud de alguien cuando nos escribes o pides unirte a Caretook.",
            "Lo que nos envías cuando informas de un problema: lo que escribes, detalles técnicos que te mostramos antes de enviar y, si la agregas, una imagen, que puede mostrar información de salud de la persona a la que se cuida. El personal de Caretook lo ve. Se borra con tu cuenta, o 90 días después de que cerremos el informe, lo que ocurra primero.",
          ],
        },
      ],
    },
    {
      id: "sources",
      heading: "De dónde proviene",
      summary:
        "De ti y de los demás miembros de tu grupo de cuidado, también mediante un Google Calendar (próximamente) o un asistente de IA que conecte un miembro. No compramos datos de salud ni los recibimos de corredores de datos.",
      formal: [
        "Recopilamos los datos de salud del consumidor de estas fuentes:",
        {
          list: [
            "Tú y los demás miembros de tu grupo de cuidado, que los escriben.",
            "El Google Calendar que conecte un miembro: los cambios hechos en el calendario que Caretook mantiene allí y los eventos que se le agregan. Nunca leemos los demás calendarios del miembro.",
            "El asistente de IA de un miembro, si conecta uno y le permite agregar y cambiar datos en su nombre.",
            "Nuestro personal, si crea un grupo de cuidado para una familia: escribe el nombre de la persona a la que se cuida.",
            "Cualquier persona que nos escribe o pide unirse a Caretook.",
          ],
        },
        "No obtenemos datos de salud del consumidor de corredores de datos ni de anunciantes.",
      ],
    },
    {
      id: "why",
      heading: "Por qué los recopilamos y usamos",
      summary:
        "Solo para dar a tu grupo de cuidado el servicio que pidió: guardar, mostrar y sincronizar sus registros, enviar los recordatorios y hacer funcionar las conexiones que activen sus miembros, mantenerlo todo seguro y responderte cuando nos escribes.",
      formal: [
        "Recopilamos y usamos los datos de salud del consumidor solo con consentimiento, o según sea necesario para prestar el Servicio que pediste, con estos fines:",
        {
          list: [
            "almacenar los registros de cuidado y mostrarlos a los miembros del grupo de cuidado al que pertenecen;",
            "sincronizar los registros entre los dispositivos de los miembros, también para el uso sin conexión;",
            "enviar los recordatorios que active un miembro, y compartir con un calendario o un asistente de IA que conecte un miembro;",
            "responder a tus mensajes y solicitudes, y a los informes de problemas, lo que nuestro personal puede hacer con la ayuda de herramientas de IA;",
            "proteger el Servicio, prevenir el fraude y los abusos, y responder a incidentes de seguridad;",
            "cumplir la ley y hacer cumplir nuestros [Términos](/es/terms).",
          ],
        },
        "No usamos los datos de salud del consumidor para publicidad, y ninguna herramienta de publicidad o de analítica tiene acceso a ellos.",
      ],
    },
    {
      id: "sharing",
      heading: "Con quién los compartimos",
      summary:
        "Con las personas de tu grupo de cuidado, los proveedores de servicios que hacen funcionar Caretook por nosotros, los calendarios o asistentes de IA que los miembros decidan conectar, y el servicio que entrega las notificaciones a un dispositivo donde un miembro las active. Otros los reciben solo en los pocos casos que se indican aquí. Nunca vendemos datos de salud.",
      formal: [
        "Categorías de destinatarios con quienes compartimos datos de salud del consumidor:",
        {
          list: [
            "Los miembros del grupo de cuidado al que pertenecen los datos, según su rol, con consentimiento (consulta [Consentimiento](#consent)). Todos los miembros del grupo pueden ver la dirección de la casa de la persona a la que se cuida, y el nombre, la relación y el teléfono de los contactos de emergencia de fuera del grupo. Solo los propietarios, administradores y cuidadores ven los números de teléfono, el correo electrónico y el seguro de la persona a la que se cuida, y los documentos de identificación y del seguro.",
            "Las personas invitadas al grupo o que piden unirse a él: antes de que acepten nada, la invitación les muestra el nombre de la persona a la que se cuida.",
            "Google, o la empresa de otra app de calendario, cuando un miembro conecta ese calendario.",
            "El proveedor de un asistente de IA, cuando un miembro lo conecta (consulta [Cómo conectar tu propio asistente de IA](#own-assistant)).",
            "Los proveedores de servicios (encargados del tratamiento) que hacen funcionar el Servicio en nuestro nombre, que se nombran más abajo.",
            "Apple, Google o la empresa de un navegador, cuando un miembro activa las notificaciones en un dispositivo: cada recordatorio de un evento, una tarea o una dosis pasa por el servicio que entrega las notificaciones de ese dispositivo. La notificación de un teléfono solo dice que hay un evento, que vence una tarea, o que algo toca o aún no está marcado, y cuándo: nunca un medicamento ni un nombre. La de un navegador va cifrada para que su servicio de notificaciones no pueda leerla. Estos servicios también ven cuándo se envía cada una, incluidos los recordatorios de dosis. Estos servicios no son nuestros encargados del tratamiento y funcionan bajo sus propios términos (consulta nuestra [Política de privacidad](/es/privacy#sharing)).",
            "Google Maps, cuando alguien toca una dirección para verla en un mapa: su dispositivo abre Google Maps con esa dirección.",
            "Las autoridades del gobierno y otros, si lo exige la ley, una citación o una orden judicial, o cuando creemos de buena fe que es necesario para proteger la seguridad de alguien.",
            "Otra empresa, si Caretook participa en una fusión, una adquisición o una venta de activos, como se describe en nuestra [Política de privacidad](/es/privacy#sharing).",
          ],
        },
        { subheading: "Proveedores de servicios" },
        "Los usamos solo para hacer funcionar el Servicio. Cada uno trata la información según sus propios términos publicados. Entre todos pueden tener cualquiera de las categorías indicadas en [Los datos de salud que recopilamos](#data-we-collect). Nuestros proveedores de servicios actuales son:",
        {
          list: [
            "Neon: nuestra base de datos.",
            "PowerSync: mantiene sincronizadas las copias de los dispositivos de tu grupo.",
            "Vercel: hace funcionar nuestro sitio web y nuestros servidores, y almacena los documentos y las fotos.",
            "Resend: envía nuestros correos.",
            "Amazon Web Services: las claves que protegen los documentos y las fotos.",
            "La empresa que aloja nuestro buzón de correo: los mensajes que nos envías.",
            "Anthropic: las herramientas de IA que nuestro personal puede usar con los mensajes de ayuda, los informes de problemas y la administración de las cuentas.",
          ],
        },
        { subheading: "Un calendario que conecte un miembro" },
        "Cualquier miembro puede conectar su propio Google Calendar (próximamente), o seguir un grupo de cuidado en otra app de calendario mediante un enlace privado. Es opcional. Google, o la empresa de la app de calendario, recibe entonces el nombre de la persona a la que se cuida y las horas de los eventos y de las tareas con fecha. Los títulos, los lugares y los nombres de los contactos se envían solo si ese miembro lo acepta y los propietarios del grupo lo permiten. El texto de las notas no se envía. Estas empresas no son nuestros proveedores de servicios: sus propios términos se aplican a lo que reciben. Cualquiera que tenga el enlace de un calendario puede leerlo sin iniciar sesión, así que mantenlo en privado. Lo que pasa con el calendario cuando lo desconectas, sales de un grupo o borras algo está en nuestra [Política de privacidad](/es/privacy#sharing).",
        { subheading: "Lo que nunca hacemos" },
        "No tenemos filiales que reciban datos de salud del consumidor. No vendemos datos de salud del consumidor y no usamos geovallas alrededor de centros de atención médica.",
      ],
    },
    {
      id: "own-assistant",
      heading: "Cómo conectar tu propio asistente de IA",
      summary:
        "Si conectas un asistente de IA que ya usas, los datos de salud que puedes ver en los grupos de cuidado a los que lo conectes llegan al proveedor que elegiste, bajo sus términos. Si lo permites, el asistente también puede agregar y cambiar datos en tu nombre, y quitar algunos de ellos. Se dejan fuera los datos personales de contacto (de los miembros, de la persona a la que se cuida y de los contactos de emergencia). Está desactivado hasta que un propietario del grupo lo active, y puedes desconectarlo de cualquier grupo en Configuración, Dispositivos.",
      formal: [
        "Un miembro de un grupo de cuidado puede decidir conectar un asistente de IA (por ejemplo, Claude o ChatGPT) a uno o más de sus grupos de cuidado, pero solo a un grupo cuyo propietario lo haya activado; está desactivado de forma predeterminada. Con los dos roles de vista fácil no se puede conectar uno.",
        { subheading: "Qué se envía y a quién" },
        "Cuando el asistente lo pide, le enviamos los datos de salud que el miembro que lo conectó puede ver en el grupo conectado sobre el que pregunta: la cronología, las notas y los eventos, los signos vitales, los medicamentos y lo que toca dar, las tareas, los períodos de cuidado, los contactos, las etiquetas, los nombres y roles de los miembros, los nombres y la relación de los contactos de emergencia de fuera del grupo, y el nombre, la edad, los pronombres, el idioma, la ciudad y el estado donde vive, las indicaciones de reanimación, el tipo de sangre, las notas para quienes ayudan, las alergias y las afecciones médicas de la persona a la que se cuida. No enviamos los datos del seguro, la fecha de nacimiento, la rutina diaria ni los datos personales de contacto: los de los miembros, de la persona a la que se cuida (incluidos la calle y el código postal) ni de los contactos de emergencia (sí se pueden enviar el teléfono, la dirección y el sitio web de un médico, un consultorio, una farmacia o un laboratorio). Si alguien escribió uno de estos datos en una nota u otro texto, el asistente puede leerlo allí. Los datos van al proveedor de IA que eligió el miembro, bajo los términos de ese proveedor, no los nuestros, incluido si conserva la conversación o la usa para entrenar sus modelos.",
        "No enviamos los documentos ni las fotos, salvo que un propietario del grupo permita que los asistentes vean los archivos, algo que está desactivado de forma predeterminada. Si está activado, y una vez que el miembro lo ha aceptado, el asistente puede ver la lista de los archivos que ese miembro puede ver (el nombre, el tipo y la fecha de cada uno, en qué está y cualquier aviso de que puede ser perturbador) y mirar las imágenes. De un PDF recibe el nombre, no el contenido. Para mostrar una imagen, nuestros servidores la descifran solo para esa respuesta y no guardan ninguna copia descifrada. Los archivos guardados como identificación o tarjeta del seguro nunca se envían. Cualquier otra imagen se envía tal como es, así que puede mostrar datos personales, como una fecha de nacimiento o una dirección.",
        { subheading: "Qué puede cambiar" },
        "Si el miembro lo permite, el asistente también puede agregar y cambiar datos en su nombre, hasta donde lo permita su rol, como registros, tareas, medicamentos, contactos, afecciones, alergias y etiquetas, y quitar algunos de ellos. Un propietario puede limitar los asistentes de un grupo a solo leer.",
        { subheading: "Qué conservamos" },
        "Antes de conectar, el miembro lo acepta en una declaración aparte. Conservamos un registro de ese consentimiento y de la conexión con cada grupo: el nombre del asistente, si puede leer o también escribir, cuándo se conectó y cuándo se usó por última vez. También conservamos los tokens de inicio de sesión que lo mantienen conectado, y la dirección web a la que vuelve cuando se conecta. Conservamos todo esto hasta que se borre el grupo de cuidado o la cuenta del miembro, también después de desconectar, salvo los tokens de inicio de sesión, que se borran una vez que vencen. Los registros y las tareas marcados como hechos mediante el asistente también llevan su nombre. Puede quedar allí, incluso después de que se borre la cuenta del miembro, el propio registro o la propia tarea, hasta que se borre el grupo. No conservamos un registro de lo que el asistente pidió o leyó. Si una solicitud falla por un problema nuestro, el registro de nuestro servidor anota qué herramienta usó y el identificador del miembro.",
        { subheading: "Cómo dejar de usarlo" },
        "Puedes retirar tu consentimiento desconectando el asistente en Configuración, Dispositivos; los propietarios y administradores de un grupo pueden desconectar el asistente de cualquier miembro, y un propietario puede desactivar la función para todo el grupo. Desconectar de un grupo deja el asistente conectado a los demás grupos del miembro. Esto detiene el acceso futuro, pero no borra lo que el proveedor ya recibió: para eso usa los controles del propio proveedor. Consulta [Consentimiento](#consent) y nuestra [Política de privacidad](/es/privacy#own-assistant).",
      ],
    },
    {
      id: "security",
      heading: "Cómo los protegemos",
      summary:
        "Los registros de cuidado se cifran en tránsito y donde los almacenamos, y el acceso se limita por rol. El personal de Caretook no navega por tu información de cuidado. Solo la vemos cuando nos pides ayuda y hace falta verla para dártela, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado tu información. También leemos los informes de problemas que nos envían, que pueden mostrarla.",
      formal: [
        "Ciframos los datos de salud del consumidor en tránsito, y en reposo en nuestras bases de datos y sus copias de seguridad, en nuestras copias de sincronización, en los documentos y las fotos que agregas y en los correos que envía el Servicio. Esa lista no incluye nuestro buzón de correo, que guarda lo que nos escribes y nuestras respuestas, ni los registros técnicos de nuestros sistemas. Verificamos el acceso en nuestros servidores en cada lectura y en cada cambio, de modo que cada miembro reciba solo lo que su rol permite. La copia sin conexión de tu dispositivo está protegida por la seguridad del propio dispositivo: nosotros no la ciframos, salvo los documentos y las fotos.",
        "Para que el Servicio funcione, nuestro personal puede ver el nombre de la persona a la que se cuida, los miembros del grupo, cuántos registros, medicamentos y contactos tiene el grupo, y los mensajes que nos envían. El personal de Caretook no navega por los registros de cuidado. Solo los vemos cuando alguien nos pide ayuda y hace falta verlos para darla, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado información. Nuestras reglas nos exigen registrar ese acceso y avisar después a los propietarios del grupo de cuidado. Los informes de problemas son distintos: cuando alguien nos envía uno, lo abrimos, y puede mostrar información de cuidado. Registramos cada vez que abrimos uno, pero no avisamos a los propietarios del grupo. Hay más detalles en la [Política de privacidad](/es/privacy#security).",
      ],
    },
    {
      id: "consent",
      heading: "Consentimiento",
      summary:
        "Te pedimos que aceptes cuando creas tu cuenta y antes de unirte a un grupo de cuidado, y te lo pedimos de nuevo antes de compartir datos de salud para algo más que hacer funcionar Caretook para ti. Puedes retirar tu consentimiento en cualquier momento.",
      formal: [
        "Recopilamos los datos de salud del consumidor con tu consentimiento, o cuando la recopilación es necesaria para prestar el Servicio que pediste. Cuando creas tu cuenta, te pedimos que aceptes este aviso. Al crear un grupo de cuidado o agregar registros de cuidado, confirmas que tienes la autoridad de la persona a la que se cuida, o de su representante legal, para registrar esa información y compartirla con los miembros del grupo.",
        "Compartir datos con un miembro nuevo de un grupo de cuidado se hace mediante una invitación, y a la persona que se une se le pide que acepte cómo se comparte la información del grupo antes de poder ver sus registros. Cuando invitas a alguien por correo electrónico, te pedimos que confirmes que la persona a la que se cuida, o quien habla por ella, estuvo de acuerdo. Conectar un asistente de IA, y enviar títulos, lugares y nombres de contactos a un calendario o en los correos de recordatorio, necesitan cada uno la aceptación del propio miembro.",
        "Aparte de los motivos legales, de seguridad y de la empresa que se indican en [Con quién los compartimos](#sharing), pediremos un consentimiento aparte antes de compartir datos de salud del consumidor para cualquier fin distinto de prestar el Servicio.",
        "Puedes retirar tu consentimiento en cualquier momento saliendo de un grupo de cuidado, quitando a miembros (si tu rol lo permite), desconectando un calendario o un asistente, o escribiendo a privacy@caretook.com. Retirar tu consentimiento no borra por sí solo lo que agregaste a un grupo (consulta [Tus derechos](#your-rights)), y puede significar que ya no podamos prestarte algunas partes del Servicio.",
      ],
    },
    {
      id: "your-rights",
      heading: "Tus derechos",
      summary:
        "Puedes preguntar si tenemos tus datos de salud y verlos, saber con quién se han compartido, pedir que se borren y retirar tu consentimiento. Cuando se borra un registro, sus palabras se borran, pero algunos datos, como su tipo y su hora, quedan hasta que se borre el grupo. No te trataremos de manera distinta por preguntar.",
      formal: [
        "Tienes derecho a:",
        {
          list: [
            "confirmar si recopilamos, compartimos o vendemos tus datos de salud del consumidor, y acceder a esos datos. Puedes descargar directamente lo que puedes ver en tus grupos de cuidado, en Configuración, Cuenta. Los documentos y las fotos aparecen en una lista en ese archivo, pero no se incluyen; el texto leído de ellos sí se incluye;",
            "recibir una lista de todos los terceros y filiales con quienes los hemos compartido o vendido, y un correo electrónico activo u otro medio de contacto de cada uno;",
            "retirar tu consentimiento para que los recopilemos y compartamos;",
            "que se borren, directamente en la app o pidiéndonoslo (consulta [Cómo hacer una solicitud](#requests)), como se describe abajo;",
            "que no se te discrimine por ejercer estos derechos.",
          ],
        },
        { subheading: "Borrar tu cuenta" },
        "Puedes borrar tu cuenta directamente en la app (Configuración, Cuenta) mientras tengas conexión. Si eres el único propietario de un grupo de cuidado con otros miembros, primero haz propietario a otro miembro o borra el grupo. Los grupos de cuidado en los que solo estás tú se borran con tu cuenta. Los registros y otros datos que agregaste a grupos de cuidado que compartías se quedan con el grupo y aparecen como agregados por “Exmiembro”. Esos registros pertenecen al grupo, pero puedes pedirnos que borremos los registros y las tareas que agregaste allí. Antes de hacerlo, nos aseguramos de que sepas lo que perderían los demás miembros, y podemos avisar a los propietarios del grupo. Si aun así quieres que se borren, los borramos, dentro del plazo de tu solicitud. Las listas compartidas del grupo, como los medicamentos, los contactos y las afecciones, se quedan, y también los eventos que se repiten y las fechas posteriores de una tarea que se repite. Nuestro personal también puede borrar una cuenta, y esos registros y tareas, sin que nadie lo pida.",
        { subheading: "Borrar registros o un grupo de cuidado" },
        "Cuando se borra un registro, sus palabras se eliminan de inmediato de nuestra base de datos. Algunos datos quedan, ocultos para el grupo, hasta que se borre el grupo, como el tipo, la hora y el autor del registro, el nombre de un síntoma y de qué medicamento era una dosis. Borrar otra cosa, como un medicamento o una tarea, también elimina sus palabras y deja datos como sus fechas y su estado; las dosis ya registradas quedan completas. Un documento o una foto que se quita, o que está en un registro, un contacto, un medicamento, una tarea o un período de cuidado borrado, se borra con su nombre y el texto leído de él después de 30 días. Un propietario puede borrar un grupo de cuidado: sus registros se borran de nuestra base de datos de inmediato, para todos los miembros, y sus documentos y fotos en unos días. [Cómo borrar tu información](/es/privacy#deletion), en nuestra Política de privacidad, dice más sobre lo que queda después de cada tipo de borrado.",
        { subheading: "Copias" },
        "Cuando nos pides que borremos tus datos, también se lo avisamos a los proveedores de servicios y a otros con quienes los compartimos. Las copias de lo que se borró desaparecen de las copias de seguridad y del historial de nuestra base de datos en un plazo de 30 días, y nuestro servicio de sincronización elimina las versiones antiguas con regularidad. Los correos que enviamos se conservan 30 días, y hasta una semana más en las copias de seguridad de nuestro proveedor de correo. Los dispositivos de los miembros eliminan sus copias la próxima vez que se sincronizan. No podemos llegar a lo que un miembro descargó o imprimió, ni a lo que una app de calendario o un asistente de IA ya recibió.",
      ],
    },
    {
      id: "requests",
      heading: "Cómo hacer una solicitud",
      summary:
        "Escribe a privacy@caretook.com o usa nuestra página de contacto. Comprobaremos quién hace la solicitud y responderemos en un plazo de 45 días. Nunca pedimos un documento de identidad ni detalles de salud.",
      formal: [
        "Envía tus solicitudes a privacy@caretook.com o por la [página de contacto](/es/contact) (elige el tema de privacidad). Responderemos en un plazo de 45 días desde que recibamos tu solicitud. Si necesitamos más tiempo (hasta 45 días adicionales), te diremos por qué. Las solicitudes son gratuitas hasta dos veces al año.",
        "Primero comprobamos quién hace la solicitud. Una solicitud sobre tu propia cuenta debe venir del correo electrónico de la cuenta, o escribimos a ese correo y esperamos tu confirmación. También puedes usar un agente autorizado: te pedimos que lo confirmes desde ese mismo correo. Nunca pedimos un documento de identidad ni detalles de salud.",
        "Como los registros de un grupo de cuidado describen a la persona a la que se cuida, las solicitudes sobre esos registros pueden venir de esa persona, de su representante legal o de un propietario del grupo de cuidado. Comprobamos quién es un propietario con el correo electrónico de su propia cuenta. En los demás casos, le pedimos a un propietario del grupo que lo confirme, o pedimos algo que muestre su autoridad para actuar. Decidimos cada una de estas solicitudes por separado.",
      ],
    },
    {
      id: "appeals",
      heading: "Apelaciones",
      summary:
        "Si rechazamos tu solicitud, puedes pedirnos que la revisemos de nuevo. Si aun así no estás conforme, puedes presentar una queja ante la fiscalía general de tu estado.",
      formal: [
        "Si decidimos no atender tu solicitud, te explicaremos por qué y cómo apelar. Para apelar, responde a nuestra decisión o escribe a privacy@caretook.com con “Apelación” en el asunto. Responderemos por escrito en un plazo de 45 días y explicaremos cualquier medida que se tome. Si se rechaza tu apelación, puedes comunicarte con la Fiscalía General del Estado de Washington en www.atg.wa.gov/file-complaint, o con la fiscalía general de tu estado.",
      ],
    },
    {
      id: "changes",
      heading: "Cambios a este aviso",
      summary:
        "Si cambiamos este aviso, actualizaremos la fecha que aparece al principio. Antes de que un cambio importante entre en vigor, publicaremos un aviso en la app. Un cambio que necesite tu aceptación no se aplica a ti hasta que lo aceptes.",
      formal: [
        "Podemos actualizar este aviso. La fecha de “última actualización” indica cuándo cambió por última vez. Antes de que un cambio importante entre en vigor, en especial uno en qué datos de salud recopilamos o en cómo los usamos o compartimos, publicaremos un aviso en la app. Si un cambio necesita tu aceptación, no se aplica a ti antes de que lo aceptes.",
      ],
    },
    {
      id: "contact",
      heading: "Contáctanos",
      summary: "Preguntas sobre este aviso: privacy@caretook.com, o nuestra página de contacto.",
      formal: [
        "Interrobang Consulting, LLC. Para privacidad: privacy@caretook.com. Para ayuda con Caretook: support@caretook.com. También puedes comunicarte con nosotros por la [página de contacto](/es/contact).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
