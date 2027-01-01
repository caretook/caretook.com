import type { accountSettings } from "../en/accountSettings";
import type { Translation } from "../namespace";

export default {
  ns: "accountSettings",
  reviewed: false,
  text: {
    saveUnreached: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.",
    signOut: "Cerrar sesión",
    seenByGroups: "Todas las personas de tus grupos de cuidado ven esto.",
    avatar: {
      title: "Avatar",
      color: "Color",
      groupColor: "Cada grupo de cuidado te da un color hasta que elijas uno.",
      icon: "Ícono",
      default: "Predeterminado",
      colors: {
        coral: "Coral",
        ochre: "Ocre",
        moss: "Musgo",
        fern: "Helecho",
        jade: "Jade",
        sky: "Cielo",
        blue: "Azul",
        violet: "Violeta",
        orchid: "Orquídea",
        rose: "Rosa",
      },
      icons: {
        flower: "Flor",
        leaf: "Hoja",
        tree: "Árbol",
        sun: "Sol",
        moon: "Luna",
        star: "Estrella",
        cloud: "Nube",
        mountain: "Montaña",
        bird: "Pájaro",
        cat: "Gato",
        dog: "Perro",
        fish: "Pez",
        coffee: "Café",
        music: "Música",
        anchor: "Ancla",
        feather: "Pluma",
      },
    },
    name: {
      title: "Nombre",
      label: "Tu nombre",
      required: "Escribe tu nombre.",
    },
    email: {
      title: "Correo electrónico",
      current: "Correo actual",
      new: "Correo nuevo",
      asked:
        "Revisa la bandeja de tu correo actual: hay un enlace para aprobar el cambio. Después enviaremos otro a la dirección nueva para terminar. Si no llega, revisa tu carpeta de spam.",
      same: "Ese ya es tu correo.",
      required: "Escribe tu nuevo correo electrónico.",
    },
    password: {
      // With a passkey on the account; the second sentence with two-factor on too.
      withPasskey: "Tienes una llave de acceso, así que tu contraseña sola no basta para iniciar sesión.",
      withCode: "Sirve con tu código de verificación en dos pasos.",
      title: "Contraseña",
      current: "Contraseña actual",
      new: "Contraseña nueva",
      help: "Al menos {{min}} caracteres. Se cerrará la sesión en tus otros dispositivos y en los asistentes conectados.",
      changed:
        "Se cambió tu contraseña. Se cerró la sesión en tus otros dispositivos y en los asistentes conectados.",
      wrongCurrent: "Esa no es tu contraseña actual.",
      none: "Tu cuenta aún no tiene contraseña. Crea una con un enlace de restablecimiento.",
      currentRequired: "Escribe tu contraseña actual.",
      forgot: "¿No sabes tu contraseña? <reset>Restablécela por correo</reset>",
    },
    export: {
      title: "Descargar mis datos",
      about:
        "Un archivo con tu cuenta y todo lo que puedes ver en tus grupos de cuidado. Contiene información privada de salud, así que guárdalo en un lugar seguro.",
      download: "Descargar",
      preparing: "Preparando…",
      offline: "Se necesita conexión para descargar tus datos.",
      done: "Se descargó tu archivo.",
      failed: "No se pudieron descargar tus datos. Revisa tu conexión e inténtalo de nuevo.",
      group: {
        title: "Descargar los datos de este grupo de cuidado",
        about:
          "Un archivo con todo lo que puedes ver en este grupo de cuidado. Las fotos y los documentos aparecen en una lista, pero no se incluyen. Contiene información privada de salud, así que guárdalo en un lugar seguro.",
      },
    },
    legal: {
      title: "Aviso legal",
      medicineNames:
        "Este producto usa datos de acceso público por cortesía de la Biblioteca Nacional de Medicina de EE. UU. (NLM), los Institutos Nacionales de la Salud, el Departamento de Salud y Servicios Humanos; la NLM no es responsable del producto y no respalda ni recomienda este ni ningún otro producto.",
      listsAge:
        "Los nombres de los suplementos provienen de la base de datos de etiquetas de suplementos dietéticos (DSLD) de los Institutos Nacionales de la Salud. Es posible que nuestras copias de estas listas no sean las más recientes.",
    },
    passkeys: {
      title: "Llaves de acceso",
      intro:
        "Inicia sesión con Face ID, Touch ID o el bloqueo de pantalla de tu dispositivo, sin contraseña ni enlace por correo. Una llave de acceso cuenta como verificación en dos pasos.",
      none: "Aún no tienes llaves de acceso.",
      staffNeeded:
        "Como parte del equipo de Caretook, necesitas una llave de acceso para abrir las páginas de administración: agrega una aquí y luego inicia sesión con ella.",
      loading: "Cargando tus llaves de acceso…",
      fallbackName: "Llave de acceso",
      added: "Agregada: {{date}}",
      add: "Agregar una llave de acceso",
      adding: "Agregando…",
      remove: "Quitar",
      removeLabel: "Quitar {{name}}, agregada: {{date}}",
      dateTime: "{{date}}, {{time}}",
      removeTitle: "¿Quitar esta llave de acceso?",
      removeWhich: "{{name}}, agregada: {{date}}.",
      removeMessage: "Ya no podrá iniciar sesión en tu cuenta.",
      removeLast:
        "Es tu única llave de acceso. Sin ella, tu contraseña, si tienes una, vuelve a iniciar sesión.",
      removeLastOnly:
        "Es tu única llave de acceso. Sin ella, tu contraseña o un enlace o código por correo vuelven a servir para iniciar sesión.",
      onlyPasskey: "Solo una llave de acceso te permite iniciar sesión.",
      signsIn:
        "Inicias sesión con tu llave de acceso o con un enlace o código por correo. Tu contraseña sola no basta.",
      signsInWithCode:
        "Inicias sesión con tu llave de acceso. También con tu contraseña, o con un enlace o código por correo, más tu código de verificación en dos pasos.",
      removing: "Quitando…",
      removed: "Se quitó la llave de acceso.",
      addedNotice:
        "Se agregó la llave de acceso. La próxima vez, elige “{{button}}” en la página de inicio de sesión.",
      addedNoticeDemo:
        "Se agregó la llave de acceso. La próxima vez, inicia sesión con tu correo y úsala cuando te la pidamos.",
      cancelled: "No se agregó ninguna llave de acceso.",
      already: "Este dispositivo ya tiene una llave de acceso para tu cuenta.",
      unsupported: "Este navegador no puede crear llaves de acceso.",
    },
    twoFactor: {
      title: "Verificación en dos pasos",
      off: "Actívala para que se pida un código de una aplicación de autenticación cada vez que inicies sesión, de modo que tu contraseña sola no pueda abrir tu cuenta.",
      on: "Activada. Al iniciar sesión se pide el código de 6 dígitos de tu aplicación de autenticación.",
      offPasskey:
        "Actívala para que se pida un código de una aplicación de autenticación cuando inicies sesión sin tu llave de acceso. Tu contraseña volverá a iniciar sesión, con el código.",
      onPasskey:
        "Activada. Al iniciar sesión sin tu llave de acceso se pide el código de 6 dígitos de tu aplicación de autenticación.",
      offOnlyPasskey:
        "Solo una llave de acceso te permite iniciar sesión, así que no se pide ningún código. Actívala y, si algún día no tienes llave de acceso, al iniciar sesión se pedirá un código.",
      onOnlyPasskey:
        "Activada. Solo una llave de acceso te permite iniciar sesión, así que no se pide ningún código. Si algún día no tienes llave de acceso, al iniciar sesión se pedirá el código.",
      turnOffPasskey:
        "Con una llave de acceso y sin código de verificación en dos pasos, tu contraseña sola deja de iniciar sesión. Tu llave de acceso o un enlace o código por correo seguirán sirviendo.",
      turnOn: "Activar",
      turnOff: "Desactivar",
      newCodes: "Códigos de respaldo nuevos",
      makeCodes: "Crear códigos nuevos",
      continue: "Continuar",
      cancel: "Cancelar",
      done: "Listo",
      turnedOff: "La verificación en dos pasos está desactivada.",
      backupCodes:
        "Guarda estos códigos de respaldo en un lugar seguro. Cada uno te permite iniciar sesión una vez si pierdes el teléfono. No se volverán a mostrar.",
      backupCodesKeep: "Guarda estos códigos de respaldo en un lugar seguro: no se volverán a mostrar.",
      backupCodesOnlyPasskey:
        "Guarda estos códigos de respaldo en un lugar seguro: no se volverán a mostrar. Si pierdes tus llaves de acceso, otra persona administradora las quita primero; después, cada código te sirve una vez para iniciar sesión.",
      password: "Tu contraseña",
      wrongPassword: "Esa no es tu contraseña.",
      passwordRequired: "Escribe tu contraseña.",
      wrongCode: "Ese código no funcionó. Escribe el código que muestra la aplicación ahora.",
      codeRequired: "Escribe el código de 6 dígitos de tu aplicación de autenticación.",
      codeLabel: "El código de 6 dígitos de la aplicación",
      setupWithQr:
        "Agrega Caretook a tu aplicación de autenticación: en este teléfono, <open>ábrelo en tu aplicación de autenticación</open>; en otro dispositivo, escanea el código QR o escribe esta clave de configuración.",
      setupWithoutQr:
        "Agrega Caretook a tu aplicación de autenticación: en este teléfono, <open>ábrelo en tu aplicación de autenticación</open>; en otro dispositivo, escribe esta clave de configuración.",
      qrCode: "Código QR para tu aplicación de autenticación",
      grace:
        "A partir del {{date}}, administrar personas y la configuración del grupo, o crear un grupo de cuidado, tendrá que esperar hasta que actives la verificación en dos pasos. Registrar los cuidados nunca espera.",
      required:
        "Administrar personas y la configuración del grupo, o crear un grupo de cuidado, tiene que esperar hasta que actives la verificación en dos pasos. Registrar los cuidados nunca espera.",
      open: "Configurarla",
    },
    delete: {
      title: "Eliminar mi cuenta",
      offline: "Se necesita conexión para eliminar tu cuenta.",
      goes: "Se eliminan tu cuenta y todo lo que contiene, y también cualquier grupo de cuidado en el que solo estés tú, con todos sus registros. Los calendarios de Caretook, con todo lo que se haya escrito en ellos, se quitan de tu cuenta de Google donde siga conectada. Esto no se puede deshacer.",
      stays:
        'En los grupos de cuidado que compartes, los registros que agregaste se quedan para los demás miembros, con la indicación "Exmiembro".',
      waiting_one: "1 cambio de este dispositivo no ha llegado al servidor y se perderá.",
      waiting_other: "{{count}} cambios de este dispositivo no han llegado al servidor y se perderán.",
      waiting_many: "{{count}} cambios de este dispositivo no han llegado al servidor y se perderán.",
      button: "Eliminar cuenta",
      deleting: "Eliminando…",
      tryAgain: "Intentar de nuevo",
      blockersFailed:
        "No se pudieron revisar tus grupos de cuidado. Revisa tu conexión e inténtalo de nuevo.",
      unanswered: "No se pudo saber si se eliminó tu cuenta. Revisa tu conexión e inténtalo de nuevo.",
      blockers:
        "Eres la única persona propietaria de estos grupos de cuidado, y hay más personas en ellos. Primero haz propietaria a otra persona o elimina el grupo de cuidado:",
      confirmTitle: "¿Eliminar tu cuenta?",
      typed: "Escribe {{email}} para confirmar",
    },
  },
} satisfies Translation<typeof accountSettings>;
