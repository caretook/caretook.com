import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The privacy policy in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). Reviewed: false; a qualified
 * reviewer still checks it against the English, which governs. It says what
 * the English one says, no more; section ids stay the English ones so a shared
 * #hash lands. Its links go to the Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Política de privacidad",
    description:
      "Cómo Caretook recopila, usa y protege tu información y la información de salud de tu familia, y las opciones que tienes.",
  },
  heading: "Política de privacidad",
  lastUpdated: "2026-12-31",
  draft: false,
  intro: [
    "Caretook ayuda a una familia a llevar el registro del cuidado de alguien. Eso significa que nos confías información de salud de una persona que quieres. Esta política explica qué recopilamos, para qué, quién puede verla y qué puedes hacer al respecto.",
    "Cada sección empieza con un resumen breve en palabras sencillas, seguido del texto formal. Si los dos parecen diferir, se aplica el texto formal. Si vives en el estado de Washington, o en cualquier lugar con una ley similar sobre datos de salud, también se aplica a ti nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy).",
  ],
  sections: [
    {
      id: "who-we-are",
      heading: "Quiénes somos",
      summary:
        "Caretook está a cargo de Interrobang Consulting, LLC. Puedes comunicarte con nosotros sobre privacidad en privacy@caretook.com o en nuestra [página de contacto](/es/contact).",
      formal: [
        "Esta política de privacidad describe cómo Interrobang Consulting, LLC (“Caretook”, “nosotros”) recopila, usa, divulga y protege la información personal a través del sitio web en caretook.com, la app web de Caretook y cualquier app móvil de Caretook (en conjunto, el “Servicio”).",
        "Puedes enviar tus preguntas sobre esta política a privacy@caretook.com o a través de la [página de contacto](/es/contact).",
      ],
    },
    {
      id: "hipaa",
      heading: "Caretook y la HIPAA",
      summary:
        "Caretook es una herramienta para familias, no para médicos, hospitales ni aseguradoras. La HIPAA no se aplica a nosotros, así que protegemos tu información con esta política, las normas de la FTC y las leyes estatales de privacidad de la salud.",
      formal: [
        "Caretook es un servicio para consumidores. No somos una “entidad cubierta” ni un “asociado comercial” según la Ley de Portabilidad y Responsabilidad de los Seguros Médicos (HIPAA). No prestamos el Servicio en nombre de profesionales de la salud, planes de salud ni centros de intercambio de información de atención médica, y no firmamos acuerdos de asociado comercial.",
        "Como la HIPAA no se aplica, la información que pones en Caretook está protegida por esta política, por la Ley de la Comisión Federal de Comercio (FTC), por la Regla de Notificación de Violaciones de Datos de Salud de la FTC (16 CFR Parte 318) y por las leyes estatales aplicables, entre ellas la ley My Health My Data Act de Washington (consulta nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy)).",
        "Si copias información de los expedientes de un médico en Caretook, la copia que queda en Caretook se rige por esta política, no por el aviso de la HIPAA de tu médico.",
      ],
    },
    {
      id: "what-we-collect",
      heading: "Qué recopilamos",
      summary:
        "Los datos de tu cuenta, la información de cuidado que tú y tu familia agregan (como notas, síntomas, medicamentos, afecciones, documentos y contactos) y la información técnica necesaria para que inicies sesión, para que la copia de todos se mantenga sincronizada y para prevenir abusos.",
      formal: [
        { subheading: "La información que nos das" },
        {
          list: [
            "Información de la cuenta: tu nombre, tu correo electrónico, tu contraseña (que guardamos solo como un hash irreversible) y el color y el ícono que eliges para tu imagen. Si activas la verificación en dos pasos, también su clave secreta y los códigos de respaldo, que guardamos cifrados.",
            "Tus propios datos de contacto, si los agregas: teléfonos, un correo de contacto y una dirección. Tú eliges, para cada grupo de cuidado en el que estés, cuáles de ellos ve. Todas las personas de ese grupo ven entonces esos datos.",
            "Datos de contacto para ti en un grupo de cuidado: un teléfono, un correo, una dirección y la relación que tienes con la persona a la que se cuida. Puedes ponerlos tú, y también los propietarios y administradores del grupo, y sus cuidadores si tú no eres propietario ni administrador, sin preguntarte antes. Si el grupo también te había guardado como contacto, se usan además los datos que guardó. Los ven todas las personas de ese grupo, en lugar de los de tu cuenta. Puedes cambiarlos o quitarlos.",
            "Configuración: tu idioma, tus unidades preferidas, tus recordatorios y tus opciones de visualización.",
            "Información del grupo de cuidado: el nombre del grupo, sus miembros y sus roles, y los correos electrónicos de las personas invitadas.",
            "La persona a la que se cuida: nombre, nombre preferido, fecha de nacimiento, pronombres, idioma, zona horaria, tipo de sangre, indicaciones de reanimación (lo que desea en una emergencia), alergias, afecciones médicas, notas para quienes ayudan y rutina diaria; sus teléfonos, correo electrónico y dirección; y sus planes de seguro.",
            "Contactos de emergencia fuera del grupo: el nombre, la relación y el teléfono de personas que quizá no tengan una cuenta.",
            "Registros de cuidado: los registros de la cronología (notas, síntomas y su gravedad, lecturas de signos vitales, eventos), los medicamentos, sus horarios y sus dosis, las tareas, los períodos de cuidado (dónde se cuidó a la persona y cuándo), las etiquetas y los contactos que guardas (nombres, especialidades o relación, teléfonos, correos electrónicos, direcciones, sitios web y notas). Guardamos quién los agregó y los cambió, y cuándo.",
            "Los documentos y las fotos que agregas, como una identificación, una tarjeta del seguro, una directiva médica o una foto en un registro, y el texto leído de los que pones en Jot o agregas como Papeles médicos.",
            "Si conectas Google Calendar (próximamente): la clave que Google nos da para tu calendario de Caretook, que guardamos cifrada; el identificador y el nombre del calendario; qué evento suyo corresponde a qué registro; y cuándo se sincronizó por última vez, con cualquier error. En un plazo de 7 días después de desconectarlo, todo esto desaparece salvo las fechas y el último error, que quedan hasta que se borre tu cuenta o el grupo de cuidado.",
            "Lo que aceptaste: qué versión de nuestros documentos legales y de cada consentimiento, y cuándo.",
            "Si pides unirte a Caretook o nos escribes: tu correo electrónico, tu nombre, a quién cuidas y cómo te enteraste de nosotros (todo opcional salvo el correo), con la página y el enlace por los que llegaste; o tu nombre, tu correo, el tema y tu mensaje.",
            "Si nos informas de un problema: lo que escribes, y detalles técnicos sobre la app y tu dispositivo, que te mostramos antes de enviar. También puedes agregar una imagen. Una imagen puede mostrar información de salud de la persona a la que se cuida. También puedes marcar una casilla para decir que podemos escribirte por correo sobre el problema; queda sin marcar si no la marcas.",
          ],
        },
        { subheading: "La información que se recopila automáticamente" },
        {
          list: [
            "Cookies y tokens que mantienen tu sesión abierta, y una cookie que recuerda tu idioma si eliges uno. Son estrictamente necesarios para el Servicio.",
            "La dirección IP y el navegador de cada sesión que inicias. Los conservamos hasta que la sesión termina o se borra la cuenta, y nuestro personal puede verlos. También conservamos una dirección IP durante alrededor de una hora para limitar los abusos.",
            "Registros de conexión: nuestro alojamiento web y nuestro servicio de sincronización registran información técnica cuando tu dispositivo se conecta (como la dirección IP, el tipo de navegador y la hora de las solicitudes), que se usa para la seguridad y para que el Servicio siga funcionando. Se conservan hasta 30 días.",
            "Visitas a nuestras páginas públicas: contamos cuántas veces se abre cada página cada día, en cada idioma, cuántas de esas visitas llegaron desde fuera de nuestro sitio y el nombre del sitio web que las envió (como google.com, nunca la dirección completa). Conservamos solo estos totales diarios. No usan cookies, no guardan nada en tu dispositivo y no contienen nada que diga quién eres, como una dirección IP. Los contamos nosotros mismos, sin ninguna empresa de analítica.",
            "Si activas las notificaciones en un dispositivo, la dirección y las claves que nos da su navegador, o el token que Apple o Google le dan a nuestra app en tu teléfono, para enviarle a ese dispositivo sus recordatorios. Lo guardamos hasta que las desactives allí, cierres sesión en ese dispositivo, o el servicio de notificaciones del dispositivo nos indique que ya no funciona.",
            "Si apuntas el escáner de nuestra app del teléfono a una etiqueta, una lista u otra página, la lectura se hace en tu teléfono. No conservamos ninguna imagen, y ni la imagen ni las palabras leídas se nos envían: recibimos solo lo que guardes después. En un iPhone, Apple cuenta los escaneos (cuántos, cuánto duran y cuánto texto, nunca las palabras), solo de las personas que aceptaron compartir datos de análisis con Apple y con los creadores de apps. En la app de Android, la lectura la hacen los lectores de texto y de códigos de barras de Google. Google dice que nunca le envían la imagen ni las palabras leídas. Sí le envían a Google datos de uso: la marca y el modelo de tu teléfono, su versión de Android, el nombre y la versión de nuestra app, un identificador de esa instalación, y cómo funcionó el lector, como velocidades, tamaños, códigos de error y qué acciones realizó. En nuestro sitio web, si completas medicamentos, contactos o resultados de laboratorio a partir de un PDF en sus propios formularios, el PDF se lee en tu navegador: no recibimos ni el archivo ni sus palabras, solo lo que guardes después.",
            "En un iPhone que tiene el modelo de Apple en el dispositivo, ese modelo lee, en tu teléfono, la foto de la pantalla de un aparato de salud (un tensiómetro, un oxímetro de pulso, un termómetro o una báscula). La foto se conserva solo hasta que guardas o cancelas, y ni la foto ni los números se envían a Apple ni a nosotros: recibimos solo la lectura que guardes después.",
            "Si le hablas a Jot en nuestra app para iPhone, la escucha se hace en tu teléfono. No conservamos ningún sonido, y ni el sonido ni las palabras oídas se nos envían: recibimos solo lo que guardes después.",
            "Cuando abres por primera vez nuestra app del teléfono, le pide a tu teléfono tu grupo de edad, porque algunos estados lo exigen. La respuesta nunca se nos envía; la app recuerda en tu teléfono solo si puede abrirse.",
            'Si pones un archivo en Jot (un PDF o una foto que elijas), o lo agregas como Papeles médicos, lo conservamos, cifrado, como archivo de ese registro una vez que el registro se guarda, como cualquier documento que agregues. Eso incluye la foto de una lista de medicamentos o de una etiqueta. Si desactivas "Guardar este documento", o haces que Jot lea el archivo como una lista de medicamentos, una etiqueta o contactos, no conservamos ningún archivo y recibimos solo lo que guardes después. El archivo se lee en tu teléfono o, si es un PDF en nuestro sitio web, en tu navegador, y no se usa ningún servicio de IA para leerlo. El texto leído de un archivo que conservamos se guarda con él en nuestros servidores, como texto legible, igual que el de una nota, para que las personas que pueden ver el archivo también puedan leer y buscar sus palabras.',
            "En tu dispositivo, la app guarda una copia de los registros de tus grupos de cuidado para que funcione sin conexión, y recuerda cosas pequeñas como el tema y tus búsquedas recientes. Al cerrar sesión se borra la copia sin conexión de ese dispositivo, junto con los cambios que aún no se enviaron, después de una advertencia. Si tu sesión termina de otra manera mientras hay cambios por enviar, la copia se queda en el dispositivo para ti hasta 30 días, y se borra la próxima vez que se abra la app después de ese plazo. Las palabras de un informe de problemas que escribes sin conexión, nunca una imagen, también esperan en tu dispositivo hasta que se envían o las descartas, y se les aplican las mismas reglas.",
          ],
        },
        "No usamos cookies publicitarias, píxeles de seguimiento ni rastreadores entre sitios en el sitio web ni en la app. No usamos analítica de terceros, salvo los datos sobre los escaneos descritos arriba: los de Google en la app de Android, y los de Apple en un iPhone cuyo dueño aceptó compartirlos.",
      ],
    },
    {
      id: "how-we-use-it",
      heading: "Cómo la usamos",
      summary:
        "Solo para que Caretook funcione para ti y tu grupo de cuidado: para mostrarle a tu familia los mismos registros, sincronizarlos entre dispositivos, mantener el servicio seguro y responderte cuando nos escribes. Nunca para publicidad.",
      formal: [
        "Usamos la información personal para:",
        {
          list: [
            "prestar el Servicio, lo que incluye mostrar los registros de cuidado a los miembros del grupo de cuidado al que pertenecen y sincronizarlos entre dispositivos;",
            "crear y proteger cuentas, prevenir abusos e investigar incidentes de seguridad;",
            "responder a tus mensajes y solicitudes, y enviarte mensajes del servicio (como los correos de inicio de sesión y de invitación, y los recordatorios si los activas);",
            "administrar las solicitudes para unirse y avisarte cuando puedas empezar a usar Caretook, si nos lo pediste;",
            "cumplir la ley y hacer cumplir nuestros [Términos](/es/terms).",
          ],
        },
        "No usamos la información de salud para publicidad, para hacerte marketing en nombre de otros ni para crear perfiles para nadie más. Para que el Servicio funcione, nuestro personal puede ver los datos de las cuentas: tu nombre y tu correo electrónico, cómo inicias sesión y tus sesiones, tus grupos de cuidado y sus miembros, el nombre de la persona a la que se cuida, y qué correos te enviamos hace poco y si se entregaron, pero no lo que decían. De un grupo de cuidado también puede ver cuántos registros, medicamentos y contactos tiene y cuándo tuvo actividad por última vez. Puede ver las solicitudes para unirse, los mensajes que nos envían y las direcciones a las que dejamos de escribir después de un correo rechazado o una denuncia de spam. Nuestro personal puede ver los informes de problemas que nos envían, con la imagen si la hay. Ve la dirección de correo completa de quien lo envía solo si marcó que podemos escribirle sobre el informe; si no, la mayor parte queda oculta. También puede cambiar el rol de un miembro o quitar a un miembro, y cuando lo hace enviamos un correo a los propietarios del grupo. Sin ese correo, puede invitar a un propietario a un grupo que no tiene ninguno, y borrar una cuenta, junto con los registros y las tareas que esa persona agregó a grupos compartidos, por ejemplo cuando esa persona nos lo pide. El personal de Caretook no navega por los registros de cuidado. Solo los vemos cuando alguien nos pide ayuda y hace falta verlos para darla, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado información. Nuestras reglas nos exigen registrar ese acceso y avisar después a los propietarios del grupo de cuidado. Los informes de problemas son distintos: cuando alguien nos envía uno, lo abrimos, y puede mostrar información de cuidado. Registramos cada vez que abrimos uno, pero no avisamos a los propietarios del grupo. Las divulgaciones que exige la ley se describen en [Quién puede ver tu información](#sharing).",
      ],
    },
    {
      id: "sharing",
      heading: "Quién puede ver tu información",
      summary:
        "Las personas de tu grupo de cuidado, los proveedores de servicios que hacen funcionar Caretook por nosotros, los calendarios o asistentes de IA que los miembros decidan conectar, y el servicio que entrega las notificaciones a un dispositivo donde las actives, y, en nuestra app de Android, el lector de texto de Google, que recibe datos de uso cuando escaneas algo, nunca la imagen ni las palabras. Si haces un aporte desde nuestra página de apoyo, Stripe procesa el pago (consulta [Apoyar a Caretook](#supporting)). Nadie más, salvo que la ley lo exija. Nunca vendemos tu información.",
      formal: [
        { subheading: "Tu grupo de cuidado" },
        "Los registros de cuidado se comparten con los miembros del grupo de cuidado al que pertenecen, según el rol de cada miembro (propietario, administrador, cuidador, observador, o una versión más fácil de los dos últimos). Todos los miembros del grupo pueden ver la dirección de la casa de la persona a la que se cuida, y el nombre, la relación y el teléfono de los contactos de emergencia de fuera del grupo. Solo los propietarios, administradores y cuidadores ven los números de teléfono, el correo electrónico y el seguro de la persona a la que se cuida, y los documentos de identificación y del seguro. Los demás miembros pueden ver tu nombre, tu imagen y tus datos de contacto: los que se pusieron para ese grupo o, si no hay, los de tu cuenta que hayas elegido mostrar a ese grupo; los propietarios y administradores también pueden ver si confirmaste tu correo electrónico y cuándo iniciaste sesión por última vez. Si te invitan por correo electrónico, o pides unirte mediante un enlace, los propietarios y administradores del grupo pueden ver tu correo electrónico; cuando pides unirte, también se lo enviamos por correo. Los grupos de cuidado son solo por invitación, y una invitación es la manera en que la información de un grupo se comparte con una persona nueva. Antes de que alguien acepte nada, la invitación le muestra el nombre de la persona a la que se cuida. Consulta [Consentimiento antes de compartir](#consent).",
        { subheading: "Un calendario que conecte un miembro" },
        "Cualquier miembro puede conectar su propio Google Calendar (próximamente), o seguir un grupo de cuidado en otra app de calendario mediante un enlace privado. Es opcional. Google, o la empresa de la app de calendario, recibe entonces el nombre de la persona a la que se cuida y las horas de los eventos y de las tareas con fecha. Los títulos, los lugares y los nombres de los contactos se envían solo si ese miembro lo acepta y los propietarios del grupo lo permiten. El texto de las notas no se envía. Estas empresas no son nuestros proveedores de servicios: sus propios términos se aplican a lo que reciben. Cualquiera que tenga el enlace de un calendario puede leerlo sin iniciar sesión, así que mantenlo en privado. Los correos de recordatorio que enviamos siguen la misma regla sobre los títulos, los lugares y los nombres de los contactos.",
        "Con Google, creamos un calendario aparte en la cuenta del miembro y usamos solo ese, nunca los demás. También leemos lo que cambia allí: mover un evento o una tarea cambia su día y su hora en Caretook, borrar un evento próximo lo cancela, y un evento agregado allí pasa a ser uno que todo el grupo puede ver, con su título. Una tarea que se borra allí antes de su fecha se vuelve a poner, y un cambio que el rol del miembro no permite se deshace. Si su rol no permite agregar eventos, el que agregue a ese calendario se borra de Google. Borrar allí algo que ya empezó no cambia nada en Caretook.",
        "Mientras Google esté conectado, un evento borrado en Caretook también se quita de allí. Al borrar tu cuenta o el grupo de cuidado se quita de Google todo el calendario de Caretook; si no logramos comunicarnos con Google, seguimos intentándolo hasta 7 días. Si desconectas Google, sales de un grupo o te quitan de él, el calendario se queda en Google hasta que lo borres allí. No podemos llegar a un calendario cuyo acceso ya terminó, ni recuperar lo que una app de calendario ya obtuvo con un enlace.",
        { subheading: "Un asistente de IA que conectes" },
        "Si decides conectar tu propio asistente de IA, la información que puedes ver en los grupos a los que lo conectes se envía al proveedor de IA que elegiste. Consulta [Cómo conectar tu propio asistente de IA](#own-assistant).",
        { subheading: "Notificaciones en tus dispositivos" },
        'Las notificaciones están desactivadas salvo que las actives en un dispositivo. Si lo haces, cada recordatorio de un evento, una tarea o una dosis pasa por el servicio que entrega las notificaciones a ese dispositivo: el de Apple en un iPhone, el de Google (Firebase Cloud Messaging) en un teléfono Android, o el servicio de notificaciones de la empresa de tu navegador (como Google, Apple o Mozilla) en un navegador. El mensaje a un navegador va cifrado, así que su servicio de notificaciones no puede leerlo. En un teléfono, Apple o Google pueden leer la notificación, así que solo dice que hay un evento, que vence una tarea, o que algo toca o aún no está marcado, y cuándo (como "Evento hoy, 9:00 a.m.", "Tarea para hoy" o "Aún sin marcar: 8:00 a.m."): nunca el nombre de la persona a la que se cuida, un medicamento, un título, un lugar ni un contacto. Estos servicios también ven la dirección del dispositivo y cuándo se envía cada mensaje. No son nuestros proveedores de servicios: funcionan bajo sus propios términos, no bajo un contrato con nosotros. Las notificaciones de un dispositivo se detienen cuando las desactivas allí o cierras sesión en él.',
        { subheading: "Escanear en Android" },
        "Si escaneas una etiqueta, una lista u otra página en nuestra app de Android, los lectores de texto y de códigos de barras de Google hacen la lectura en tu teléfono y le envían a Google los datos de uso que se indican en Información que se recopila automáticamente. Google no recibe de nosotros la imagen, las palabras leídas ni tu nombre. Google no es nuestro proveedor de servicios en esto: sus propios términos se aplican a lo que recibe.",
        { subheading: "Proveedores de servicios" },
        "Usamos proveedores de servicios para alojar el Servicio, almacenar y sincronizar datos, enviar correos y hacer funcionar las herramientas de IA que nuestro personal puede usar. Los usamos solo para hacer funcionar el Servicio. Cada uno trata la información según sus propios términos publicados. Nuestros proveedores de servicios actuales son:",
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
        { subheading: "Otros servicios" },
        "Cuando eliges una contraseña, la comparamos con Have I Been Pwned, un servicio público que no es uno de estos proveedores de servicios y que no está cubierto por un contrato con nosotros. Solo le enviamos los primeros cinco caracteres de una versión codificada (hash) de la contraseña: nunca la contraseña, tu nombre ni tu correo electrónico, ni nada que te identifique.",
        "Si tocas una dirección para verla en un mapa, tu dispositivo abre Google Maps con esa dirección.",
        { subheading: "Motivos legales" },
        "Podemos divulgar información si lo exige la ley, una citación o una orden judicial, o cuando creemos de buena fe que la divulgación es necesaria para proteger la seguridad de alguien. Cuando la ley lo permita, te avisaremos antes.",
        { subheading: "Transferencias de la empresa" },
        "Si Caretook participa en una fusión, una adquisición o una venta de activos, la información personal puede transferirse como parte de esa operación, sujeta a esta política. Publicaremos un aviso en la app antes de que tu información quede sujeta a una política de privacidad distinta.",
        { subheading: "Lo que nunca hacemos" },
        {
          list: [
            "Nunca vendemos información personal ni información de salud.",
            "Nunca la compartimos con anunciantes ni con corredores de datos.",
            "Nunca permitimos que herramientas de publicidad o de analítica accedan a la información de salud.",
          ],
        },
      ],
    },
    {
      id: "supporting",
      heading: "Apoyar a Caretook",
      summary:
        "Si haces un aporte desde nuestra página [Apoyar a Caretook](/es/support), Stripe recibe el pago en su propia página. Nunca vinculamos un aporte con tu cuenta de Caretook ni con nada de lo que registras, y guardamos sus registros el tiempo que exige la ley tributaria.",
      formal: [
        "Si decides hacer un aporte desde nuestra página [Apoyar a Caretook](/es/support), pagas en la página de Stripe, no en la nuestra. Stripe recopila los datos de tu tarjeta, tu nombre, tu correo electrónico, y el código postal y el país de facturación, según su propia política de privacidad, y nos comparte tu nombre, tu correo electrónico, el código postal y el país de facturación, y la marca y los últimos cuatro dígitos de tu tarjeta para que podamos llevar los registros que exige la ley tributaria, responder preguntas sobre recibos y reembolsos, y prevenir el fraude. Nunca vinculamos un aporte con una cuenta de Caretook ni con nada de lo registrado en Caretook, y nunca lo usamos para marketing. Guardamos estos registros el tiempo que exige la ley tributaria, así que una solicitud de eliminación no puede borrarlos.",
      ],
    },
    {
      id: "consent",
      heading: "Consentimiento antes de compartir",
      summary:
        "Un grupo de cuidado guarda información sobre la salud de otra persona. Invita solo a personas con las que la persona a tu cuidado (o su representante legal) esté de acuerdo en compartirla. Te pedimos que aceptes cuando creas tu cuenta y antes de unirte a un grupo.",
      formal: [
        "Recopilamos y compartimos datos de salud del consumidor solo con consentimiento, o cuando es necesario para prestar el Servicio que pediste. Cuando creas tu cuenta, te pedimos que aceptes esta política, nuestros [Términos](/es/terms) y nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy). Al crear un grupo de cuidado o agregar registros de cuidado, confirmas que tienes la autoridad de la persona a la que se cuida, o de su representante legal, para registrar esa información y compartirla con los miembros del grupo.",
        "Invitar a alguien a un grupo de cuidado comparte con esa persona los registros del grupo. Cuando invitas a alguien por correo electrónico, te pedimos que confirmes que la persona a la que se cuida, o quien habla por ella, estuvo de acuerdo. Antes de que una persona se una a un grupo de cuidado, se le pide que acepte cómo se comparte la información del grupo. Puedes retirar tu consentimiento en cualquier momento saliendo del grupo, quitando a un miembro (si tu rol lo permite) o pidiéndonos que borremos información (consulta [Cómo borrar tu información](#deletion)).",
      ],
    },
    {
      id: "ai",
      heading: "Funciones de IA",
      summary:
        "Cuando Caretook usa IA con los registros de tu grupo de cuidado, funciona en tu propio dispositivo. Recibimos solo lo que guardas, y nada va a una empresa de IA (conectar tu propio asistente es decisión tuya: consulta la sección siguiente). Nuestro personal puede apoyarse en herramientas de IA para responder los mensajes de ayuda, clasificar los informes de problemas y administrar las cuentas. Solo usamos empresas de IA que no entrenan con esta información y la conservan solo por un tiempo limitado. Si agregamos funciones de IA para los registros de cuidado, solo usaremos proveedores de IA que no conserven tus datos ni entrenen con ellos, y actualizaremos antes esta política.",
      formal: [
        "Nuestro personal puede apoyarse en herramientas de IA para responder los mensajes que nos envían, para procesar los informes de problemas, con la imagen si la hay, y para administrar las cuentas, usando los datos de las cuentas que se describen en [Cómo la usamos](#how-we-use-it). Un mensaje o un informe de problemas puede mostrar información de salud. Las empresas que hacen funcionar estas herramientas actúan por nosotros, según sus términos para clientes empresariales. No pueden usar esta información para entrenar sus modelos, y pueden conservarla solo por un tiempo limitado. No damos a estas herramientas los registros de tu grupo de cuidado, salvo lo que muestre un mensaje o la imagen de un informe.",
        "El Servicio no envía actualmente registros de cuidado a proveedores de inteligencia artificial (IA). El único modelo de IA que se usa con información de cuidado, el que en un iPhone lee la pantalla de un aparato de salud, funciona en el propio teléfono y no envía nada. Si en el futuro ofrecemos funciones de IA (por ejemplo, resumir una cronología), usaremos solo proveedores de IA a quienes un contrato les prohíba conservar la información que enviamos más allá de lo necesario para procesar la solicitud y usarla para entrenar o mejorar sus modelos. Antes de que una función así procese tu información, actualizaremos esta política y pediremos tu consentimiento cuando la ley lo exija.",
      ],
    },
    {
      id: "own-assistant",
      heading: "Cómo conectar tu propio asistente de IA",
      summary:
        "Si decides conectar Claude, ChatGPT u otro asistente de IA que ya usas, lo que puedes ver en cada grupo al que lo conectes llega al proveedor que elegiste, bajo los términos de ese proveedor. Está desactivado en cada grupo hasta que un propietario lo active. Puedes desconectarlo de cualquier grupo en cualquier momento en Configuración, Dispositivos.",
      formal: [
        "Un miembro puede conectar un asistente de IA que ya usa (por ejemplo, Claude o ChatGPT) a uno o más de sus grupos de cuidado, y elegir en cada uno si puede solo leer o también agregar registros. Es opcional y es independiente de cualquier cosa que haga Caretook por su cuenta. Está desactivado en cada grupo de cuidado hasta que un propietario del grupo lo active, solo se pueden elegir los grupos donde está activado, y el propietario puede desactivarlo de nuevo en cualquier momento.",
        { subheading: "Qué se envía y a quién" },
        "Cuando el asistente lo pide, le enviamos la información que el miembro que lo conectó puede ver en el grupo de cuidado conectado sobre el que pregunta: el nombre y la zona horaria del grupo, las unidades preferidas del propio miembro, la cronología, las notas y los eventos, los signos vitales, los medicamentos y lo que toca dar, las tareas, los períodos de cuidado, los contactos (incluidos los teléfonos, las direcciones y los sitios web de médicos, consultorios, farmacias y laboratorios, pero nunca el correo electrónico de un contacto), las etiquetas del grupo y a qué está asignada cada una, los nombres y roles de los miembros, los nombres y la relación de los contactos de emergencia de fuera del grupo, y el nombre, la edad, los pronombres, el idioma, la ciudad y el estado donde vive, las indicaciones de reanimación, el tipo de sangre, las notas para quienes ayudan, las alergias y las afecciones médicas de la persona a la que se cuida (con los nombres de los contactos que las diagnosticaron o las tratan). No enviamos los datos del seguro, la fecha de nacimiento ni los datos personales de contacto: los correos electrónicos, teléfonos y direcciones de los miembros, de la persona a la que se cuida (incluidos la calle y el código postal), de los contactos de emergencia ni de ningún otro contacto (como un vecino, un familiar o un asistente particular). Si alguien escribió uno de estos datos en una nota u otro texto, el asistente puede leerlo allí. La información va al proveedor de IA que eligió el miembro. Caretook no es el encargado del tratamiento de ese proveedor ni lo controla: los términos y la configuración de privacidad del propio proveedor se aplican a lo que recibe, incluido si conserva la conversación o la usa para entrenar sus modelos. Revisa esa configuración antes de conectar.",
        "No enviamos los documentos ni las fotos, salvo que un propietario del grupo permita que los asistentes vean los archivos, algo que está desactivado de forma predeterminada. Si está activado, y una vez que el miembro lo ha aceptado, el asistente puede ver la lista de los archivos que ese miembro puede ver (el nombre, el tipo y la fecha de cada uno, en qué está y cualquier aviso de que puede ser perturbador) y mirar las imágenes. De un PDF recibe el nombre, no el contenido. Para mostrar una imagen, nuestros servidores la descifran solo para esa respuesta y no guardan ninguna copia descifrada. Los archivos guardados como identificación o tarjeta del seguro nunca se envían. Cualquier otra imagen se envía tal como es, así que puede mostrar datos personales, como una fecha de nacimiento o una dirección.",
        "Antes de conectar, el miembro debe marcar una declaración en la que acepta que la información de los grupos que marque va a su proveedor elegido. Si el miembro lo permite, el asistente también puede agregar y cambiar datos en su nombre, hasta donde lo permita su rol, como registros, tareas, medicamentos, contactos, afecciones, alergias y etiquetas, y quitar algunos de ellos. Un propietario puede limitar los asistentes de un grupo a solo leer. Cada registro y cada tarea que agrega el asistente se guarda como propio del miembro. Los registros y las tareas que agrega el asistente se marcan como hechos mediante él. Algunos otros cambios, como mover la hora de un medicamento, no se marcan.",
        { subheading: "Qué conservamos" },
        {
          list: [
            "El consentimiento del miembro: qué declaración aceptó y cuándo.",
            "La conexión, en cada grupo: el nombre del asistente, el grupo, si puede leer o también escribir, cuándo se conectó y cuándo se usó por última vez.",
            "Los tokens de inicio de sesión que lo mantienen conectado, y la dirección web a la que vuelve cuando se conecta.",
          ],
        },
        "Los conservamos hasta que se borre el grupo de cuidado o la cuenta del miembro, también después de desconectar, salvo los tokens de inicio de sesión, que se borran una vez que vencen. No conservamos un registro de lo que el asistente pidió o leyó. Si una solicitud falla por un problema nuestro, el registro de nuestro servidor anota qué herramienta usó y el identificador del miembro.",
        { subheading: "Cómo dejar de usarlo" },
        "Un miembro puede desconectar cualquiera de sus asistentes en Configuración, Dispositivos. Los propietarios y administradores de un grupo pueden ver los asistentes conectados del grupo y desconectar cualquiera de ellos, y un propietario puede apagar el interruptor del grupo, lo que desconecta de una vez el asistente de todos los miembros. Volver a activar el interruptor no reconecta a nadie. Un miembro que sale del grupo, o al que se quita, también queda desconectado de él. Desconectar de un grupo deja el asistente conectado a los demás grupos del miembro. Desconectar detiene el acceso futuro, pero no puede recuperar lo que el proveedor ya recibió: para que lo borre, usa los controles del propio proveedor. Consulta también [Consentimiento antes de compartir](#consent).",
      ],
    },
    {
      id: "security",
      heading: "Cómo la protegemos",
      summary:
        "Los registros de cuidado se cifran en tránsito y donde los almacenamos, y el acceso se limita por rol. El personal de Caretook no navega por tu información de cuidado. Solo la vemos cuando nos pides ayuda y hace falta verla para dártela, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado tu información. También leemos los informes de problemas que nos envían, que pueden mostrarla. Ningún sistema es perfecto, así que también nos preparamos para lo que pase si algo sale mal.",
      formal: [
        "Usamos medidas de protección administrativas y técnicas adecuadas a la sensibilidad de la información de salud. Incluyen el cifrado en tránsito (TLS); el cifrado en reposo de nuestras bases de datos y sus copias de seguridad, de nuestras copias de sincronización, de los documentos y las fotos que agregas y de los correos que envía el Servicio; controles de acceso por rol que se verifican en nuestros servidores en cada lectura y en cada cambio; contraseñas guardadas como hash; y tokens de acceso de corta duración. El acceso del personal a los registros de cuidado se limita a los casos descritos en [Cómo la usamos](#how-we-use-it), y nuestras reglas nos exigen registrarlo y avisar después a los propietarios del grupo de cuidado. Los informes de problemas son la excepción que se describe allí.",
        "Los documentos y las fotos también se cifran en tu dispositivo antes de enviarse. El texto leído de ellos no: se guarda como el de una nota. Nosotros guardamos las claves, para que los miembros de tu grupo puedan abrirlos: no es un cifrado de extremo a extremo.",
        "La copia sin conexión de tu dispositivo está protegida por la seguridad del propio dispositivo (como su código de acceso y la protección de su almacenamiento); nosotros no la ciframos, salvo los documentos y las fotos. Al cerrar sesión se borra. Si tu sesión termina de otra manera mientras hay cambios por enviar, puede quedarse hasta 30 días (consulta [Qué recopilamos](#what-we-collect)). Mantén tu dispositivo bloqueado y cierra sesión en los dispositivos compartidos.",
        "Ningún método de transmisión o de almacenamiento es completamente seguro, y no podemos garantizar una seguridad absoluta.",
      ],
    },
    {
      id: "breach",
      heading: "Si hay una violación de seguridad",
      summary:
        "Si alguien accede a información de salud o se comparte sin autorización, avisaremos con rapidez a las personas afectadas, a la FTC y a quienes la ley exija, dentro de los plazos legales.",
      formal: [
        "Caretook cumple la Regla de Notificación de Violaciones de Datos de Salud de la FTC. Si descubrimos una violación de seguridad de registros personales de salud no protegidos, lo que incluye la adquisición o divulgación no autorizada de información de salud identificable, notificaremos a las personas afectadas sin demora injustificada y a más tardar 60 días calendario después de descubrirla, notificaremos a la Comisión Federal de Comercio y a los medios de comunicación cuando la Regla lo exija. También daremos los avisos que exija la ley estatal.",
        "Los avisos describirán qué pasó, qué información estuvo involucrada, qué estamos haciendo al respecto y qué puedes hacer para protegerte.",
      ],
    },
    {
      id: "deletion",
      heading: "Cómo borrar tu información",
      summary:
        "Puedes borrar tu cuenta directamente en la app: abre Configuración y luego Cuenta. También se borra cualquier grupo de cuidado en el que solo estés tú, y los registros que agregaste a grupos compartidos se quedan allí. Si eres el único propietario de un grupo de cuidado con otros miembros, primero haz propietario a otra persona o borra el grupo. También puedes pedirnos que lo hagamos, en privacy@caretook.com o por la página de contacto. En la app también puedes borrar registros, salir de un grupo o quitar miembros. Cuando sales de un grupo o te quitan de él, se borran los datos de contacto que tenía para ti. Si el grupo también te había guardado como contacto, conserva ese contacto tal como lo guardó. Cuando borras un registro, sus palabras se borran, pero quedan algunos datos, como su tipo y su hora.",
      formal: [
        { subheading: "Tu cuenta" },
        "Puedes borrar tu cuenta directamente en la app (Configuración, Cuenta) mientras tengas conexión. Esto no se puede deshacer. También puedes pedirnos que borremos tu cuenta y tu información personal escribiendo a privacy@caretook.com o usando la [página de contacto](/es/contact). En los dos casos, si eres el único propietario de un grupo de cuidado que tiene otros miembros, primero debes hacer propietario a otro miembro o borrar el grupo. Si nos escribes, verificaremos tu solicitud, responderemos en un plazo de 45 días (consulta el [Aviso sobre datos de salud del consumidor](/es/health-data-privacy) para ver los detalles) y te confirmaremos cuando el borrado esté hecho.",
        "Al borrar tu cuenta se borran tu acceso, tus datos de contacto (también los que los grupos de cuidado tienen para ti), las invitaciones que recibiste, el calendario que creamos en tu cuenta de Google si sigue conectada (Google Calendar estará disponible próximamente), los grupos de cuidado en los que solo estás tú, y cualquier solicitud para unirte y mensajes de contacto con la dirección de correo exacta de la cuenta. También se borran los informes de problemas que enviaste, con la imagen si la hay. Si un grupo de cuidado también te había guardado como contacto, se borran de él tus teléfonos, tu correo electrónico y tu dirección. Se quedan el nombre, la relación y las notas que escribió el grupo.",
        "Lo que queda después de borrar tu cuenta:",
        {
          list: [
            "Los registros y otros datos que agregaste a grupos de cuidado que compartías. Los registros de cuidado pertenecen al grupo de cuidado, que sus propietarios cuidan para la familia, y los demás miembros dependen de ellos. Se quedan con el grupo y aparecen como agregados por “Exmiembro”.",
            "Tu nombre, como texto, en las tareas que seguían asignadas a ti cuando saliste de un grupo de cuidado o te quitaron de él (no las que tomaste por tu cuenta). Si todavía estás en el grupo cuando borras tu cuenta, sus tareas dejan de mostrar tu nombre como la persona asignada.",
            "Tu nombre donde alguien lo escribió o te mencionó con una @, como en una nota.",
            "Si un correo a tu dirección fue rechazado, o se denunció como spam, un registro de la dirección que impide que volvamos a escribirle.",
            "La constancia de lo que aceptaste, con el identificador de tu cuenta, sin tu nombre ni tu correo electrónico.",
            "Nuestro registro de las acciones del personal, que puede incluir un correo electrónico.",
            "La copia de cualquier mensaje que nos enviaste que esté en nuestro buzón de ayuda, hasta que la borremos allí.",
          ],
        },
        "Esos registros pertenecen al grupo, pero puedes pedirnos que borremos los registros y las tareas que agregaste a grupos de cuidado que compartías. Antes de hacerlo, nos aseguramos de que sepas lo que perderían los demás miembros, y podemos avisar a los propietarios del grupo. Si aun así quieres que se borren, los borramos, dentro del plazo de tu solicitud. Las listas compartidas del grupo, como los medicamentos, los contactos y las afecciones, se quedan, y también los eventos que se repiten y las fechas posteriores de una tarea que se repite. Nuestro personal también puede borrar una cuenta, y esos registros y tareas, sin que nadie lo pida.",
        { subheading: "Registros y otros datos" },
        "En la app, los miembros cuyo rol lo permite pueden borrar registros, y cualquier miembro puede salir de un grupo de cuidado. Cuando se borra un registro, sus palabras se eliminan de inmediato de nuestra base de datos. Algunos datos quedan, ocultos para el grupo, hasta que se borre el grupo: datos como el tipo, la hora y el autor del registro, el nombre de un síntoma, de qué medicamento era una dosis y su estado, qué tipo de cambio anotó el registro y sus vínculos con etiquetas, contactos y tareas.",
        "Borrar otra cosa, como un medicamento, un contacto, una tarea, un período de cuidado o un evento que se repite, también elimina sus palabras y deja datos como sus fechas, su estado y sus reglas de repetición. Las dosis ya registradas quedan completas, y un registro anterior puede conservar el nombre de un contacto o de una hora de medicamentos que se borró.",
        "Un documento o una foto que se quita, o que está en un registro, un contacto, un medicamento, una tarea o un período de cuidado borrado, se borra con su nombre y el texto leído de él después de 30 días.",
        { subheading: "Un grupo de cuidado" },
        "Un propietario puede borrar un grupo de cuidado. Sus registros se borran de nuestra base de datos de inmediato, para todos los miembros, y sus documentos y fotos en unos días. Lo que queda, sin el nombre de nadie, es la constancia de lo que las personas aceptaron al unirse al grupo, al pedir unirse o al invitar a alguien. También queda nuestro registro de las acciones del personal: anota el borrado y, si nuestro personal creó el grupo o invitó a un propietario, puede incluir el nombre del grupo y el correo electrónico de ese propietario.",
        { subheading: "Copias" },
        "Las copias de lo que se borró desaparecen de las copias de seguridad y del historial de nuestra base de datos en un plazo de 30 días, y nuestro servicio de sincronización elimina las versiones antiguas con regularidad. Los dispositivos de los miembros eliminan sus copias la próxima vez que se sincronizan. No podemos llegar a lo que un miembro descargó o imprimió, ni a lo que una app de calendario o un asistente de IA ya recibió (consulta [Quién puede ver tu información](#sharing)).",
        "Podemos conservar información limitada cuando la ley lo exija, y te avisaremos si lo hacemos.",
      ],
    },
    {
      id: "retention",
      heading: "Cuánto tiempo la conservamos",
      summary:
        "Hasta que la borres, en la mayoría de los casos: tu cuenta y los registros de tu grupo de cuidado se conservan hasta entonces. Los registros de conexión, los correos enviados y las copias de seguridad se eliminan solos en unas semanas.",
      formal: [
        "Conservamos tu cuenta hasta que se borre, y los registros de un grupo de cuidado hasta que se borre el grupo. Lo que queda después de un borrado se describe en [Cómo borrar tu información](#deletion). Conservamos otra información durante estos plazos:",
        {
          list: [
            "Las copias de seguridad y el historial de nuestra base de datos: hasta 30 días.",
            "Los registros de conexión de nuestro alojamiento web y de nuestro servicio de sincronización: hasta 30 días.",
            "La dirección IP y el navegador de una sesión: hasta que la sesión termina o se borra la cuenta. Una dirección IP que se conserva para limitar los abusos: alrededor de una hora.",
            "Los correos que enviamos: 30 días, y hasta una semana más en las copias de seguridad de nuestro proveedor de correo.",
            "Los mensajes de contacto: hasta que nos pidas borrarlos o borres tu cuenta. La copia enviada a nuestro buzón de ayuda se queda hasta que la borremos allí.",
            "Las solicitudes para unirse: hasta que nos pidas borrarlas o borres tu cuenta.",
            "Los documentos y las fotos que se quitaron, o que están en un registro, un contacto, un medicamento, una tarea o un período de cuidado borrado: 30 días.",
            "Los informes de problemas, con la imagen si la hay: hasta que borres tu cuenta o hasta 90 días después de que cerremos el informe, lo que ocurra primero.",
            "Los totales diarios de visitas a nuestras páginas públicas: sin fecha límite. No dicen nada de quién las visitó.",
          ],
        },
      ],
    },
    {
      id: "your-rights",
      heading: "Tus derechos y opciones",
      summary:
        "Puedes ver, corregir, descargar o borrar tu información, y retirar tu consentimiento. Damos estos derechos a todas las personas, vivan donde vivan, y no te trataremos de manera distinta por usarlos.",
      formal: [
        "Sujeto a verificación, puedes pedir acceso a tu información personal, su corrección, su borrado o una copia de ella, saber con qué terceros se ha compartido y retirar tu consentimiento. Según dónde vivas, puedes tener derechos adicionales conforme a leyes como la ley My Health My Data Act de Washington o la Ley de Privacidad del Consumidor de California. Atendemos estas solicitudes de todas las personas usuarias.",
        "Puedes hacer la mayor parte directamente en la app. En Configuración, Cuenta está Descargar mis datos: un archivo con tu cuenta y todo lo que puedes ver en tus grupos de cuidado. Los documentos y las fotos aparecen en la lista, pero no se incluyen; el texto leído de ellos sí.",
        "Para hacer una solicitud, escribe a privacy@caretook.com o usa la [página de contacto](/es/contact). Si rechazamos una solicitud, puedes apelar (consulta el [Aviso sobre datos de salud del consumidor](/es/health-data-privacy#appeals)). No te discriminaremos por ejercer tus derechos.",
      ],
    },
    {
      id: "demo",
      heading: "La demostración",
      summary:
        "La demostración en demo.caretook.com tiene su propia página breve: [Privacidad en la demostración](https://demo.caretook.com/es/privacy).",
      formal: [
        "Lo que escribes en la demostración lo cubren esa página y nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy). Si pides unirte a Caretook desde la demostración, esta política cubre tu solicitud.",
      ],
    },
    {
      id: "children",
      heading: "Menores de edad",
      summary:
        "Las cuentas son para personas de 13 años o más. Una familia puede llevar registros sobre un niño o una niña a su cuidado, pero los menores de 13 años no deben registrarse por su cuenta.",
      formal: [
        "El Servicio no está dirigido a menores de 13 años, y debes tener al menos 13 años para crear una cuenta. Si tienes menos de 18 años, necesitas el permiso de tu padre, tu madre o tu tutor legal. Un padre, una madre o un tutor legal puede registrar información de cuidado de un menor a su cargo. Si crees que un menor de 13 años creó una cuenta, comunícate con nosotros y la borraremos.",
      ],
    },
    {
      id: "changes",
      heading: "Cambios a esta política",
      summary:
        "Si cambiamos esta política, actualizaremos la fecha que aparece al principio. Antes de que un cambio importante entre en vigor, publicaremos un aviso en la app. Un cambio que necesite tu aceptación no se aplica a ti hasta que lo aceptes.",
      formal: [
        "Podemos actualizar esta política. La fecha de “última actualización” indica cuándo cambió por última vez. Antes de que un cambio importante entre en vigor, en especial uno en cómo usamos o compartimos la información de salud, publicaremos un aviso en la app. Si un cambio necesita tu aceptación, no se aplica a ti antes de que lo aceptes.",
      ],
    },
    {
      id: "contact",
      heading: "Contáctanos",
      summary:
        "Preguntas o solicitudes sobre privacidad: privacy@caretook.com, o nuestra página de contacto.",
      formal: [
        "Interrobang Consulting, LLC. Para privacidad: privacy@caretook.com. Para ayuda con Caretook: support@caretook.com. También puedes comunicarte con nosotros por la [página de contacto](/es/contact).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
