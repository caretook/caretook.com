import type { settings } from "../en/settings";
import type { Translation } from "../namespace";

export default {
  ns: "settings",
  reviewed: false,
  text: {
    title: "Configuración",
    pages: {
      account: { label: "Cuenta", description: "Tu perfil, tus datos de contacto, el acceso y tus datos" },
      display: {
        label: "Pantalla",
        description: "Idioma, unidades, diseño de la cronología y modo fácil",
      },
      devices: {
        label: "Dispositivos",
        description: "Dónde tienes la sesión iniciada, y cómo cerrarla en un dispositivo",
      },
      "not-saved": {
        label: "Cambios no guardados",
        description: "Cambios de este dispositivo que el servidor no guardó",
      },
      flags: {
        label: "Funciones en prueba",
        description: "Activa o desactiva funciones sin terminar en este dispositivo, para probar",
      },
    },
    accountTabs: {
      label: "Páginas de la cuenta",
      account: "Perfil",
      contact: "Contacto",
      "sign-in": "Acceso",
      data: "Datos",
    },
    helpSite: {
      label: "Ayuda (en inglés)",
      description: "Guías para usar Caretook, en nuestro sitio de ayuda",
    },
    flags: {
      help: "Aquí las funciones sin terminar vienen activadas. Desactiva una para ver la app sin ella. Solo se guarda en este dispositivo.",
      changed: "Cambiado en este dispositivo",
      reset: "Restablecer todo",
      none: "Ahora no hay funciones en prueba.",
    },
    saved: {
      done: "Se guardó.",
      pending: "Se guardó en este dispositivo. Se sincronizará cuando tengas conexión y la sesión iniciada.",
      pendingPage:
        "Se guardó en este dispositivo. Se enviará cuando esta página vuelva a cargarse con conexión y la sesión iniciada.",
      failed: "No se pudo guardar. Vuelve a intentarlo.",
    },
    notSet: "Sin especificar",
    storage: {
      group: { title: "Almacenamiento de documentos", about: "Documentos añadidos a este grupo de cuidado." },
      person: {
        title: "Tu almacenamiento de documentos",
        about: "Documentos que has añadido, en todos tus grupos de cuidado.",
      },
      used: "{{used}} de {{limit}}",
      bar: "Almacenamiento usado",
    },
    // The files that fill the group's search, on its Data tab.
    mostWords: {
      title: "Archivos con más palabras",
      about: "La búsqueda guarda las palabras de los archivos de este grupo de cuidado, hasta un límite.",
      used: "{{percent}} % del límite usado",
      full: "La búsqueda está llena: los archivos nuevos se guardan, pero no se podrán buscar sus palabras.",
      bar: "Búsqueda usada",
      share: "{{percent}} % del límite",
      little: "Menos del 0.1 % del límite",
      help: 'Quita un archivo que no necesites para hacer espacio. Un archivo guardado con la búsqueda llena se puede buscar después de abrirlo y tocar "Leer este archivo".',
    },
    layout: {
      title: "Diseño",
      options: "Opciones de vista",
      rows: "Compacto",
      cards: "Completo",
    },
    units: {
      title: "Unidades",
      help: "Cómo ves los signos vitales. Cada persona de tus grupos de cuidado puede elegir sus propias unidades.",
      measure: {
        temperature: "Temperatura",
        weight: "Peso",
        glucose: "Azúcar en la sangre",
        volume: "Volumen de líquidos",
        energy: "Energía de los alimentos",
      },
    },
    timeline: {
      title: "Diseño de la cronología",
      help: "Cómo se ven los registros en tus cronologías. También puedes cambiarlo en la propia cronología.",
      easyMode: "Modo fácil",
      easyHelp:
        "Una cronología más sencilla, con letra grande. También puedes cambiarlo en la propia cronología.",
      easyAlways: "Siempre",
      easyNever: "Nunca",
    },
    scanLight: {
      title: "Luz del escáner",
      says: {
        never: "Nunca se enciende sola.",
        dark: "Se enciende sola solo a oscuras.",
        dim: "Se enciende sola con poca luz.",
        most: "Se enciende sola en casi cualquier lugar.",
        always: "Siempre se enciende.",
      },
      never: "Nunca",
      always: "Siempre",
      reset: "Restablecer",
      lookOn: "Último escaneo {{seen}}, luz encendida · ajuste {{limit}}",
      lookOff: "Último escaneo {{seen}}, luz apagada · ajuste {{limit}}",
    },
    contact: {
      offline: "Se necesita conexión para ver y editar tus datos de contacto.",
      check: "Revisa los campos marcados.",
      help: "Tus grupos ven estos datos solo donde los marques abajo. Un grupo también puede tener sus propios datos para ti, y entonces ve esos.",
      groups: {
        title: "Lo que ve cada grupo",
        help: "Todas las personas de un grupo ven lo que marques para él. Un grupo al que te unas más adelante no ve nada hasta que lo marques.",
        none: "No hay en tu cuenta",
        offline: "Se necesita conexión para cambiar lo que ve un grupo.",
      },
      email: "Correo de contacto",
      emailHelp: "El correo con el que inicias sesión ({{email}}) es privado, a menos que lo escribas aquí.",
      address: "Dirección",
    },
    devices: {
      offline:
        "Se necesita conexión para ver tus dispositivos y asistentes, y para cerrar su sesión o desconectarlos.",
      help: "Dónde tienes la sesión iniciada. Cierra la sesión en un dispositivo que ya no uses o que hayas perdido.",
      current: "Este dispositivo",
      lastActive: "Última actividad: {{when}}",
      none: "No tienes la sesión iniciada en ningún otro lugar.",
      signOut: "Cerrar sesión",
      signOutOf: "Cerrar sesión en {{device}}, última actividad: {{when}}",
      signOutOthers: "Cerrar sesión en todos los demás",
      signOutTitle: "¿Cerrar sesión en {{device}}?",
      signOutOthersTitle: "¿Cerrar sesión en todos los demás dispositivos?",
      signOutMessage:
        "Irá a la página de inicio de sesión la próxima vez que tenga conexión, y dejará de recibir actualizaciones en un máximo de 15 minutos.",
      signOutOthersMessage_one:
        "El otro dispositivo irá a la página de inicio de sesión la próxima vez que tenga conexión. La sesión sigue iniciada en este dispositivo.",
      signOutOthersMessage_two:
        "Los otros dos dispositivos irán a la página de inicio de sesión la próxima vez que tengan conexión. La sesión sigue iniciada en este dispositivo.",
      signOutOthersMessage_many:
        "Los otros {{count}} dispositivos irán a la página de inicio de sesión la próxima vez que tengan conexión. La sesión sigue iniciada en este dispositivo.",
      signOutOthersMessage_other:
        "Los otros {{count}} dispositivos irán a la página de inicio de sesión la próxima vez que tengan conexión. La sesión sigue iniciada en este dispositivo.",
      signingOut: "Cerrando sesión…",
      signedOut: "Se cerró la sesión en {{device}}.",
      signedOutOthers: "Se cerró la sesión en todos los demás dispositivos.",
      signOutFailed: "No se pudo cerrar la sesión en ese dispositivo. Vuelve a intentarlo.",
      name: {
        unknown: "Dispositivo desconocido",
        unknownBrowser: "Navegador desconocido",
        browserOn: "{{browser}} en {{os}}",
      },
    },
    assistants: {
      title: "Asistentes conectados",
      none: "No conectaste ningún asistente de IA a un grupo de cuidado.",
      connect: "Cómo conectar un asistente a {{group}}",
      unnamedGroup: "un grupo de cuidado",
      connected: "Fecha de conexión: {{when}}",
      lastUsed: "Último uso: {{when}}",
      notUsed: "Aún sin usar",
      disconnect: "Desconectar",
      disconnectFrom: "Desconectar {{name}} de {{group}}",
      disconnectTitle: "¿Desconectar {{name}}?",
      disconnectTitleClosing: "¿Desconectar?",
      disconnectMessage:
        "Dejará de acceder a {{group}} de inmediato. Puedes volver a conectarlo más adelante.",
      disconnecting: "Desconectando…",
      disconnected: "Se desconectó {{name}} de {{group}}.",
      disconnectFailed: "No se pudo desconectar ese asistente. Vuelve a intentarlo.",
    },
    notSaved: {
      help: "Cambios de este dispositivo que el servidor no guardó. El resto de tu grupo nunca los vio: vuelve a hacerlos si todavía importan y luego descártalos aquí.",
      none: "Se guardaron todos los cambios de este dispositivo.",
      tryAgain: "Volver a intentar",
      dismiss: "Descartar",
      dismissAll: "Descartar todo",
      unreachable: "No se pudo contactar con el servidor. Vuelve a intentarlo más tarde.",
      changes_one: "{{count}} cambio",
      changes_many: "{{count}} cambios",
      changes_other: "{{count}} cambios",
    },
  },
} satisfies Translation<typeof settings>;
