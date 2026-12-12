import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The privacy policy in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false, and a
 * qualified reviewer checks it against the English, which governs. It says what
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
  lastUpdated: "2026-12-11",
  draft: true,
  intro: [
    "Caretook ayuda a una familia a llevar el registro del cuidado de alguien. Eso significa que nos confías información de salud de una persona que quieres. Esta política explica qué recopilamos, para qué, quién puede verla y qué puedes hacer al respecto.",
    "Cada sección empieza con un resumen breve en palabras sencillas, seguido del texto formal. Si los dos parecen diferir, se aplica el texto formal. Si vives en el estado de Washington, o en cualquier lugar con una ley similar sobre datos de salud, también se aplica a ti nuestro [Aviso sobre datos de salud del consumidor](/es/health-data-privacy).",
  ],
  sections: [
    {
      id: "who-we-are",
      heading: "Quiénes somos",
      summary:
        "Caretook está a cargo de [Nombre legal de la empresa]. Puedes comunicarte con nosotros sobre privacidad en [correo de privacidad] o en nuestra [página de contacto](/es/contact).",
      formal: [
        "Esta política de privacidad describe cómo [Nombre legal de la empresa] (“Caretook”, “nosotros”) recopila, usa, divulga y protege la información personal a través del sitio web en caretook.com, la app web de Caretook y cualquier app móvil de Caretook (en conjunto, el “Servicio”).",
        "Nuestra dirección postal es [dirección postal]. Puedes enviar tus preguntas sobre esta política a [correo de privacidad] o a través de la [página de contacto](/es/contact).",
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
        "Los datos de tu cuenta, la información de cuidado que tú y tu familia agregan (notas, síntomas, signos vitales, eventos, profesionales de salud) y la poca información técnica necesaria para que inicies sesión y para que la copia de todos se mantenga sincronizada.",
      formal: [
        { subheading: "La información que nos das" },
        {
          list: [
            "Información de la cuenta: tu nombre, tu correo electrónico, tu contraseña (que guardamos solo como un hash irreversible) y, si la agregas, una foto de perfil.",
            "Configuración: tus unidades preferidas y tus opciones de visualización.",
            "Información del grupo de cuidado: el nombre del grupo, sus miembros y sus roles, y el perfil de la persona a la que se cuida (nombre, nombre preferido y fecha de nacimiento).",
            "Registros de cuidado: los registros de la cronología (notas, síntomas y su gravedad, lecturas de signos vitales, eventos), el texto de las notas escritas en conjunto, quién las editó y cuándo, y los profesionales de salud que incluyes (nombres, especialidades, teléfonos, direcciones y notas).",
            "Si te unes a nuestra lista de espera o nos escribes: tu correo electrónico, tu nombre, a quién cuidas y cómo te enteraste de nosotros (todo opcional salvo el correo), o tu nombre, tu correo y tu mensaje.",
          ],
        },
        { subheading: "La información que se recopila automáticamente" },
        {
          list: [
            "Cookies y tokens de inicio de sesión que mantienen tu sesión abierta. Son estrictamente necesarios para el Servicio.",
            "La información técnica básica que registran nuestros proveedores de alojamiento cuando tu dispositivo se conecta (como la dirección IP, el tipo de navegador y la hora de las solicitudes), que se usa para la seguridad y para que el Servicio siga funcionando. [Período de conservación de los registros del servidor.]",
            "En tu dispositivo, la app guarda una copia de los registros de tus grupos de cuidado para que funcione sin conexión, y recuerda preferencias pequeñas (como el tema claro u oscuro). Al cerrar sesión se borra la copia sin conexión de ese dispositivo.",
          ],
        },
        "No usamos cookies publicitarias, píxeles de seguimiento, rastreadores entre sitios ni analítica de terceros en el sitio web ni en la app.",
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
            "responder a tus mensajes y solicitudes, y enviarte mensajes del servicio (como los correos de inicio de sesión o de invitación);",
            "administrar la lista de espera y avisarte cuando puedas empezar a usar Caretook, si nos lo pediste;",
            "cumplir la ley y hacer cumplir nuestros [Términos](/es/terms).",
          ],
        },
        "No usamos la información de salud para publicidad, para hacerte marketing en nombre de otros ni para crear perfiles para nadie más. El personal de Caretook no navega por los registros de cuidado. Solo los vemos cuando alguien nos pide ayuda y hace falta verlos para darla, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado información. Nuestras reglas nos exigen registrar ese acceso y avisar después a los propietarios del grupo de cuidado. Las divulgaciones que exige la ley se describen en [Quién puede ver tu información](#sharing).",
      ],
    },
    {
      id: "sharing",
      heading: "Quién puede ver tu información",
      summary:
        "Las personas de tu grupo de cuidado, los proveedores de servicios que hacen funcionar Caretook por nosotros, y nadie más, salvo que la ley lo exija. Nunca vendemos tu información.",
      formal: [
        { subheading: "Tu grupo de cuidado" },
        "Los registros de cuidado se comparten con los miembros del grupo de cuidado al que pertenecen, según el rol de cada miembro (propietario, administrador, cuidador u observador). Los demás miembros pueden ver tu nombre y tu foto de perfil. Los grupos de cuidado son solo por invitación, y una invitación es la manera en que la información de un grupo se comparte con una persona nueva. Consulta [Consentimiento antes de compartir](#consent).",
        { subheading: "Un asistente de IA que conectes" },
        "Si decides conectar tu propio asistente de IA, la información que puedes ver en los grupos a los que lo conectes se envía al proveedor de IA que elegiste. Consulta [Cómo conectar tu propio asistente de IA](#own-assistant).",
        { subheading: "Proveedores de servicios" },
        "Usamos proveedores de servicios para alojar el Servicio, almacenar y sincronizar datos y enviar correos. Solo procesan la información siguiendo nuestras instrucciones, bajo contratos escritos que les exigen protegerla y no usarla para sus propios fines. Nuestros proveedores de servicios actuales son: [lista de proveedores de servicios y lo que hace cada uno].",
        "Cuando eliges una contraseña, la comparamos con Have I Been Pwned, un servicio público que no es uno de estos proveedores de servicios y que no está cubierto por un contrato con nosotros. Solo le enviamos los primeros cinco caracteres de una versión codificada (hash) de la contraseña: nunca la contraseña, tu nombre ni tu correo electrónico, ni nada que te identifique.",
        { subheading: "Motivos legales" },
        "Podemos divulgar información si lo exige la ley, una citación o una orden judicial, o cuando creemos de buena fe que la divulgación es necesaria para proteger la seguridad de alguien. Cuando la ley lo permita, te avisaremos antes.",
        { subheading: "Transferencias de la empresa" },
        "Si Caretook participa en una fusión, una adquisición o una venta de activos, la información personal puede transferirse como parte de esa operación, sujeta a esta política. Te avisaremos antes de que tu información quede sujeta a una política de privacidad distinta.",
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
      id: "consent",
      heading: "Consentimiento antes de compartir",
      summary:
        "Un grupo de cuidado guarda información sobre la salud de otra persona. Invita solo a personas con las que la persona a tu cuidado (o su representante legal) esté de acuerdo en compartirla. Pedimos consentimiento antes de recopilar o compartir información de salud.",
      formal: [
        "Recopilamos y compartimos datos de salud del consumidor solo con consentimiento, o cuando es necesario para prestar el Servicio que pediste. Cuando creas un grupo de cuidado o agregas registros de cuidado, confirmas que tienes la autoridad de la persona a la que se cuida, o de su representante legal, para registrar esa información y compartirla con los miembros del grupo.",
        "Invitar a alguien a un grupo de cuidado comparte con esa persona los registros del grupo. Antes de que una persona se una a un grupo de cuidado, se le pide que acepte cómo se comparte la información del grupo. Puedes retirar tu consentimiento en cualquier momento saliendo del grupo, quitando a un miembro (si tu rol lo permite) o pidiéndonos que borremos información (consulta [Cómo borrar tu información](#deletion)).",
      ],
    },
    {
      id: "ai",
      heading: "Funciones de IA",
      summary:
        "Caretook en sí no usa IA con tu información hoy (conectar tu propio asistente es decisión tuya: consulta la sección siguiente). Si agregamos funciones de IA propias, solo usaremos proveedores de IA que no conserven tus datos ni entrenen con ellos, y actualizaremos antes esta política.",
      formal: [
        "El Servicio no envía actualmente registros de cuidado a proveedores de inteligencia artificial (IA). Si en el futuro ofrecemos funciones de IA (por ejemplo, resumir una cronología), usaremos solo proveedores de IA a quienes un contrato les prohíba conservar la información que enviamos más allá de lo necesario para procesar la solicitud y usarla para entrenar o mejorar sus modelos. Antes de que una función así procese tu información, actualizaremos esta política y pediremos tu consentimiento cuando la ley lo exija.",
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
        "Cuando el asistente lo pide, le enviamos la información que el miembro que lo conectó puede ver en el grupo de cuidado conectado sobre el que pregunta: la cronología, las notas y los eventos, los signos vitales, los medicamentos y lo que toca dar, las citas, las tareas, los profesionales de salud (incluidos los teléfonos, las direcciones y los sitios web de médicos, consultorios y farmacias, pero nunca el correo electrónico de un profesional), las etiquetas del grupo y a qué está asignada cada una, los nombres y roles de los miembros, y el nombre, la edad, las alergias y las afecciones médicas de la persona a la que se cuida (con los nombres de los profesionales que las diagnosticaron o las tratan). No enviamos datos personales de contacto: los correos electrónicos, teléfonos y direcciones de los miembros, de la persona a la que se cuida, de los contactos de emergencia ni de los profesionales anotados como “otro” (como un vecino o un asistente particular). La información va al proveedor de IA que eligió el miembro. Caretook no es el encargado del tratamiento de ese proveedor ni lo controla: los términos y la configuración de privacidad del propio proveedor se aplican a lo que recibe, incluido si conserva la conversación o la usa para entrenar sus modelos. Revisa esa configuración antes de conectar.",
        "Antes de conectar, el miembro debe marcar una declaración en la que acepta que la información de los grupos que marque va a su proveedor elegido. Si el miembro lo permite, el asistente también puede agregar registros y tareas en su nombre, como una dosis, una nota o una cita, y agregar o quitar etiquetas. Cada registro y cada tarea se guarda como propio del miembro y se marca como hecho mediante el asistente.",
        { subheading: "Qué conservamos" },
        {
          list: [
            "El consentimiento del miembro: qué declaración aceptó y cuándo.",
            "La conexión, en cada grupo: el nombre del asistente, el grupo, si puede leer o también escribir, cuándo se conectó y cuándo se usó por última vez.",
          ],
        },
        "No conservamos un registro de lo que el asistente pidió o leyó.",
        { subheading: "Cómo dejar de usarlo" },
        "Un miembro puede desconectar cualquiera de sus asistentes en Configuración, Dispositivos. Los propietarios y administradores de un grupo pueden ver los asistentes conectados del grupo y desconectar cualquiera de ellos, y un propietario puede apagar el interruptor del grupo, lo que desconecta de una vez el asistente de todos los miembros. Volver a activar el interruptor no reconecta a nadie. Un miembro que sale del grupo, o al que se quita, también queda desconectado de él. Desconectar de un grupo deja el asistente conectado a los demás grupos del miembro. Desconectar detiene el acceso futuro, pero no puede recuperar lo que el proveedor ya recibió: para que lo borre, usa los controles del propio proveedor. Consulta también [Consentimiento antes de compartir](#consent).",
      ],
    },
    {
      id: "security",
      heading: "Cómo la protegemos",
      summary:
        "La información se cifra en tránsito y en reposo en nuestros servidores, y el acceso se limita por rol. El personal de Caretook no navega por tu información de cuidado. Solo la vemos cuando nos pides ayuda y hace falta verla para dártela, o para investigar un problema de seguridad o un error que pueda haber expuesto o dañado tu información. Ningún sistema es perfecto, así que también nos preparamos para lo que pase si algo sale mal.",
      formal: [
        "Usamos medidas de protección administrativas, técnicas y físicas adecuadas a la sensibilidad de la información de salud, incluido el cifrado en tránsito (TLS) y el cifrado en reposo de nuestras bases de datos y copias de seguridad, controles de acceso por rol que se verifican en nuestros servidores en cada lectura y en cada cambio, contraseñas guardadas como hash y tokens de acceso de corta duración. El acceso del personal a los registros de cuidado se limita a los casos descritos en [Cómo la usamos](#how-we-use-it), y nuestras reglas nos exigen registrarlo y avisar después a los propietarios del grupo de cuidado.",
        "La copia sin conexión de tu dispositivo está protegida por la seguridad del propio dispositivo (como su código de acceso y la protección de su almacenamiento). Al cerrar sesión se borra. Mantén tu dispositivo bloqueado y cierra sesión en los dispositivos compartidos.",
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
        "Puedes borrar tu cuenta directamente en la app: abre Configuración y luego Cuenta. También se borra cualquier grupo de cuidado en el que solo estés tú, y los registros que agregaste a grupos compartidos se quedan allí. Si eres el único propietario de un grupo de cuidado con otros miembros, primero haz propietario a otra persona o borra el grupo. También puedes pedirnos que lo hagamos, en [correo de privacidad] o por la página de contacto. En la app también puedes borrar registros, salir de un grupo o quitar miembros.",
      formal: [
        "Puedes borrar tu cuenta directamente en la app (Configuración, Cuenta) mientras tengas conexión. Esto no se puede deshacer, y cualquier grupo de cuidado en el que solo estés tú se borra con ella. También puedes pedirnos que borremos tu cuenta y tu información personal escribiendo a [correo de privacidad] o usando la [página de contacto](/es/contact). En los dos casos, si eres el único propietario de un grupo de cuidado que tiene otros miembros, primero debes hacer propietario a otro miembro o borrar el grupo. Si nos escribes, verificaremos tu solicitud, responderemos en un plazo de 45 días (consulta el [Aviso sobre datos de salud del consumidor](/es/health-data-privacy) para ver los detalles) y te confirmaremos cuando el borrado esté hecho.",
        "En la app, quienes escriben pueden borrar registros de la cronología, lo que los oculta para todos en el grupo, y cualquier miembro puede salir de un grupo de cuidado. Un registro borrado se elimina de forma permanente de nuestros sistemas cuando se pide el borrado, y de las copias de seguridad en un plazo de [período de conservación de las copias de seguridad].",
        "Los registros de cuidado pertenecen a un grupo de cuidado, y los demás miembros dependen de ellos. Cuando borras tu cuenta, los registros que agregaste a un grupo de cuidado se quedan con ese grupo, a menos que nos pidas borrarlos también, o que un propietario borre el grupo. [Revisión: confirmar esta regla y el trato de un grupo cuyo último propietario borra su cuenta.]",
        "Podemos conservar información limitada cuando la ley lo exija, y te avisaremos si lo hacemos.",
      ],
    },
    {
      id: "retention",
      heading: "Cuánto tiempo la conservamos",
      summary:
        "Mientras tu cuenta o tu grupo de cuidado esté activo, y después solo el tiempo que exija la ley.",
      formal: [
        "Conservamos la información personal mientras tu cuenta esté activa o según haga falta para prestar el Servicio. Las entradas de la lista de espera se conservan hasta que empieces a usar Caretook o nos pidas quitarlas. Los mensajes de contacto se conservan durante [período de conservación]. Las copias de seguridad se sobrescriben en un plazo de [período de conservación de las copias de seguridad].",
      ],
    },
    {
      id: "your-rights",
      heading: "Tus derechos y opciones",
      summary:
        "Puedes ver, corregir, descargar o borrar tu información, y retirar tu consentimiento. Damos estos derechos a todas las personas, vivan donde vivan, y no te trataremos de manera distinta por usarlos.",
      formal: [
        "Sujeto a verificación, puedes pedir acceso a tu información personal, su corrección, su borrado o una copia de ella, saber con qué terceros se ha compartido y retirar tu consentimiento. Según dónde vivas, puedes tener derechos adicionales conforme a leyes como la ley My Health My Data Act de Washington o la Ley de Privacidad del Consumidor de California. Atendemos estas solicitudes de todas las personas usuarias.",
        "Para hacer una solicitud, escribe a [correo de privacidad] o usa la [página de contacto](/es/contact). Si rechazamos una solicitud, puedes apelar (consulta el [Aviso sobre datos de salud del consumidor](/es/health-data-privacy#appeals)). No te discriminaremos por ejercer tus derechos.",
      ],
    },
    {
      id: "children",
      heading: "Menores de edad",
      summary:
        "Las cuentas son para personas adultas. Una familia puede llevar registros sobre un niño o una niña a su cuidado, pero los menores no deben registrarse por su cuenta.",
      formal: [
        "El Servicio no está dirigido a menores de edad, y debes tener al menos 18 años para crear una cuenta. Un padre, una madre o un tutor legal puede registrar información de cuidado de un menor a su cargo. Si crees que un menor creó una cuenta, comunícate con nosotros y la borraremos.",
      ],
    },
    {
      id: "changes",
      heading: "Cambios a esta política",
      summary:
        "Si cambiamos esta política, actualizaremos la fecha que aparece al principio. Si los cambios son importantes, te avisaremos antes y volveremos a pedir tu consentimiento cuando la ley lo exija.",
      formal: [
        "Podemos actualizar esta política. La fecha de “última actualización” indica cuándo cambió por última vez. Si hacemos cambios importantes, en especial en cómo usamos o compartimos la información de salud, te avisaremos en el Servicio o por correo electrónico antes de que el cambio entre en vigor, y obtendremos tu consentimiento cuando se requiera.",
      ],
    },
    {
      id: "contact",
      heading: "Contáctanos",
      summary:
        "Preguntas o solicitudes sobre privacidad: [correo de privacidad], o nuestra página de contacto.",
      formal: [
        "[Nombre legal de la empresa], [dirección postal]. Correo electrónico: [correo de privacidad]. También puedes comunicarte con nosotros por la [página de contacto](/es/contact).",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
