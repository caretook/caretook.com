import type { connections } from "../en/connections";
import type { Translation } from "../namespace";

export default {
  ns: "connections",
  reviewed: false,
  text: {
    meta: {
      calendar: "Calendario y recordatorios",
      assistants: "Asistentes",
      section: "Configuración del grupo",
    },
    unknownAction: "Acción desconocida.",
    calendar: {
      title: "Calendario y recordatorios",
      save: {
        saving: "Guardando…",
        failed: "No se pudo guardar. Vuelve a intentarlo.",
        reload: "Recargar",
        reloading: "Recargando…",
      },
      reminders: {
        title: "Recordatorios",
        explained: "Recordatorios de este grupo, por correo o como notificaciones en tus dispositivos.",
        todosNote:
          "Las tareas que te asignan te lo recuerdan la mañana en que vencen, o 1 h antes de la hora de vencimiento.",
        cap: "Elige hasta {{max}}.",
        unknown: "Se necesita conexión para mostrar tus recordatorios.",
        on: "Enviarme recordatorios por correo",
        when: "Cuándo",
        doses: {
          note: "Los recordatorios de dosis solo llegan a dispositivos con las notificaciones activadas. Sin señal pueden llegar tarde o no llegar, así que no cuentes con ellos como alarma.",
          due: "Cuando toquen dosis",
          unmarked: "Cuando una hora después no estén marcadas",
        },
        push: {
          on: "Avisarme también en este dispositivo",
          note: "Para cada grupo de cuidado en el que tengas recordatorios activados. Dice cuándo, no qué.",
          blocked: "Las notificaciones de Caretook están desactivadas en los ajustes de este dispositivo.",
          dismissed: "No se permitieron las notificaciones. Vuelve a activarlo y elige Permitir.",
          unsupported:
            "Este navegador no puede recibir notificaciones. Llegan a la app de Caretook para el teléfono.",
          failed: "Este dispositivo no pudo activar las notificaciones. Inténtalo más tarde.",
          notSaved: "No se pudo cambiar. Revisa tu conexión e inténtalo de nuevo.",
        },
      },
      feed: {
        title: "Suscripción de calendario",
        explained:
          "Un enlace privado que muestra en tu propia aplicación de calendario (Apple, Google, Outlook) los eventos de este grupo y las tareas con día de vencimiento, desde 90 días atrás hasta 90 días adelante.",
        secret:
          "Cualquiera que tenga el enlace puede ver el calendario, así que mantenlo privado. Solo se muestra ahora: si lo pierdes, genera uno nuevo.",
        says: {
          generic: 'Dice solo "Evento para …", la hora y un enlace de vuelta a Caretook.',
          details:
            "Incluye títulos, lugares y profesionales de salud, como elegiste en Detalles fuera de Caretook.",
        },
        unknown: "Se necesita conexión para mostrar tu suscripción.",
        create: "Crear suscripción de calendario",
        creating: "Creando…",
        linkLabel: "El enlace de tu suscripción",
        copy: "Copiar enlace",
        copied: "Enlace copiado.",
        copyFailed: "No se pudo copiar el enlace. Selecciónalo arriba y cópialo a mano.",
        addApple: "Agregar a Apple",
        addGoogle: "Agregar a Google",
        addOutlook: "Agregar a Outlook",
        active:
          "Tu suscripción está activa. Por seguridad, el enlace solo se muestra cuando se crea. Genera uno nuevo para obtener otro.",
        activeMade:
          "Tu suscripción está activa (enlace creado el {{date}}). Por seguridad, el enlace solo se muestra cuando se crea. Genera uno nuevo para obtener otro.",
        regenerate: "Generar de nuevo",
        revoke: "Revocar",
        working: "Procesando…",
        regenerateTitle: "¿Generar de nuevo el enlace de la suscripción?",
        regenerateWarning:
          "El enlace anterior deja de funcionar: los calendarios que lo usan dejan de actualizarse hasta que agregues el nuevo.",
      },
      google: {
        title: "Google Calendar",
        explained:
          "Caretook crea un calendario propio en tu cuenta de Google y lo mantiene al día. Tus otros calendarios nunca se leen ni se modifican.",
        offline: "Se necesita conexión para mostrar Google Calendar.",
        unavailable: "Google Calendar estará disponible próximamente.",
        loadFailed: "No se pudo cargar Google Calendar. Vuelve a intentarlo más tarde.",
        loading: "Cargando…",
        connect: "Conectar Google Calendar",
        reconnect: "Volver a conectar Google",
        syncing: "Se sincroniza con <name>{{name}}</name> en tu cuenta de Google.",
        lastSynced: "Última sincronización: {{when}}.",
        notSynced: "Aún sin sincronizar.",
        disconnect: "Desconectar",
        disconnecting: "Desconectando…",
        disconnectTitle: "¿Desconectar Google Calendar?",
        disconnectMessage: "El calendario se queda en Google, pero deja de actualizarse.",
        outcome: {
          connected: "Google Calendar está conectado. Tu calendario se llenará en el próximo minuto.",
          expired: "Ese inicio de sesión de Google venció. Vuelve a intentar Conectar.",
          denied: "No se conectó Google Calendar: no se dio acceso.",
          otherAccount:
            "Esa cuenta de Google no es la que está conectada aquí, o su calendario ya no existe. Desconecta y vuelve a conectar.",
          failed: "No se pudo conectar Google Calendar. Vuelve a intentarlo.",
        },
        error: {
          revoked:
            "Google quitó el acceso de Caretook. Vuelve a conectar Google para mantener tu calendario al día.",
          calendarGone:
            "El calendario de Caretook ya no está en tu cuenta de Google. Desconecta y vuelve a conectar.",
        },
      },
      details: {
        title: "Detalles fuera de Caretook",
        explained:
          'Los correos, tu suscripción de calendario y Google Calendar dicen solo "Evento para {{recipient}}", la hora y un enlace de vuelta a Caretook.',
        explainedGoogleSoon:
          'Los correos, tu suscripción de calendario y Google Calendar (próximamente) dicen solo "Evento para {{recipient}}", la hora y un enlace de vuelta a Caretook.',
        unknown: "Se necesita conexión para mostrar tu elección.",
        toggle: "Incluir títulos, lugares y profesionales de salud",
        forbidden: "Los propietarios de tu grupo mantienen los detalles privados.",
        stale: "El texto cambió desde que aceptaste el {{date}}. Activa esto para aceptar de nuevo.",
        agreed: "Aceptaste el {{date}}.",
      },
    },
    remind: {
      muted: "Sin recordatorios para este.",
      off: "Tus recordatorios por correo están desactivados, así que no se envía nada para este. Actívalos en Calendario y recordatorios.",
      nothing: "No se envía nada: elige al menos una hora.",
      email: "Correo: {{when}}",
    },
    assistants: {
      title: "Asistentes",
      card: "Asistentes de IA",
      offline: "Se necesita conexión para cambiar los asistentes o ver quién está conectado.",
      explained:
        "Los miembros pueden conectar su propio asistente de IA, como Claude o ChatGPT, para leer este grupo de cuidado y agregar registros por ellos. Lo que lee un asistente va a la empresa que lo fabrica, según los términos de esa empresa.",
      explainedReadOnly:
        "Los miembros pueden conectar su propio asistente de IA, como Claude o ChatGPT, para leer este grupo de cuidado. Lo que lee un asistente va a la empresa que lo fabrica, según los términos de esa empresa.",
      readOnlyHelp:
        "Los asistentes pueden leer este grupo de cuidado, pero no agregarle nada. No se desconecta a nadie, y al desactivar esto las conexiones aprobadas para escribir vuelven a poder escribir.",
      status: {
        on: "Los asistentes están activados para este grupo de cuidado.",
        offOwner: "Los asistentes están desactivados para este grupo de cuidado.",
        off: "Los asistentes están desactivados para este grupo de cuidado. Solo un propietario puede activarlos.",
      },
      devicesLink:
        "Tus propios asistentes conectados están en <devices>Configuración → Dispositivos</devices>.",
      switch: {
        label: "Permitir que los miembros conecten asistentes",
        saving: "Guardando…",
        on: "Los asistentes están activados.",
        off: "Los asistentes están desactivados.",
        turnOffTitle: "¿Desactivar los asistentes?",
        turnOff: "Desactivar",
      },
      readOnly: {
        label: "Solo lectura",
        saved: "Los asistentes solo pueden leer.",
        savedOff: "Los asistentes pueden leer y agregar registros.",
      },
      files: {
        label: "Permitir que los asistentes vean los archivos",
        help: "Los asistentes pueden ver la lista de las fotos y los documentos que su miembro puede ver, y mirar las imágenes. Las identificaciones y las tarjetas del seguro nunca se envían. Un asistente conectado antes de que esto existiera no recibe archivos hasta que su miembro lo desconecte y lo vuelva a conectar.",
        saved: "Los asistentes pueden ver los archivos.",
        savedOff: "Los asistentes no pueden ver los archivos.",
        statusOn:
          "Los asistentes pueden ver los archivos, menos las identificaciones y las tarjetas del seguro. Lo decidió un propietario.",
        statusOff: "Los asistentes no pueden ver los archivos. Solo un propietario puede cambiarlo.",
      },
      turnOffMessage: {
        none: "Ahora no hay asistentes conectados. Al volver a activarlos no se reconecta a nadie: cada miembro se conecta y acepta de nuevo.",
        some_one:
          "Desconecta 1 asistente. Al volver a activarlos no se reconecta a nadie: cada miembro se conecta y acepta de nuevo.",
        some_many:
          "Desconecta {{count}} asistentes. Al volver a activarlos no se reconecta a nadie: cada miembro se conecta y acepta de nuevo.",
        some_other:
          "Desconecta {{count}} asistentes. Al volver a activarlos no se reconecta a nadie: cada miembro se conecta y acepta de nuevo.",
      },
      connections: {
        title: "Asistentes conectados",
        none: "Nadie ha conectado un asistente a este grupo de cuidado.",
        who: "{{who}} · {{client}}",
        connected: "Conectado {{when}}",
        lastUsed: "Último uso: {{when}}",
        notUsed: "Aún sin usar",
        disconnect: "Desconectar",
        disconnectLabel: "Desconectar {{client}} de {{who}}",
        disconnecting: "Desconectando…",
        disconnected: "Se desconectó {{client}} de {{who}}.",
        confirmTitle: "¿Desconectar {{client}} de {{who}}?",
        confirmTitleClosing: "¿Desconectar?",
        confirmMessage:
          "Dejará de acceder a este grupo de cuidado de inmediato. Puede volver a conectarlo mientras los asistentes estén activados.",
      },
    },
    guide: {
      title: "Conecta tu asistente",
      intro:
        "Dale esta dirección a tu asistente y sigue los pasos del tuyo. Los menús cambian de vez en cuando: cada página de ayuda tiene los pasos actuales.",
      address: "Dirección",
      copy: "Copiar",
      copied: "Copiado",
      copyFailed: "No se pudo copiar. Selecciona la dirección de arriba y cópiala a mano.",
      off: {
        owner:
          "Los asistentes están desactivados para este grupo de cuidado. Actívalos arriba y luego conecta el tuyo.",
        member:
          "Los asistentes están desactivados para este grupo de cuidado, así que una conexión aún no funcionaría. Solo un propietario puede activarlos.",
        account:
          "Ninguno de tus grupos de cuidado permite asistentes todavía, así que una conexión no funcionaría. Un propietario los activa en Configuración del grupo → Asistentes.",
      },
      viewer: {
        group:
          "Aquí eres observador, así que tu asistente puede leer este grupo de cuidado, pero no agregarle nada.",
        account:
          "Eres observador en los grupos de cuidado que permiten asistentes, así que tu asistente puede leer, pero no agregar nada.",
        some: "Donde eres observador, tu asistente puede leer, pero no agregar nada.",
      },
      claude: {
        help: "Ayuda de Claude sobre conectores personalizados",
        steps: {
          open: "En Claude, abre Personalizar y luego Conectores.",
          add: "Elige Agregar y luego Agregar conector personalizado. Pega la dirección de arriba, elige Continuar, ponle el nombre Caretook y elige Agregar.",
          connect: "Elige Conectar, inicia sesión en Caretook, elige el grupo de cuidado y acepta.",
          ask: "En un chat, pulsa el botón más, elige Conectores, activa Caretook y pregunta lo que quieras.",
        },
      },
      chatgpt: {
        help: "Ayuda de ChatGPT sobre conectores",
        steps: {
          add: "En ChatGPT en la web, abre Plugins, pulsa el botón más y elige Add custom MCP server.",
          create:
            "Ponle el nombre Caretook, pega la dirección de arriba, elige OAuth, marca la casilla de que lo entiendes y elige Create as a plugin.",
          install:
            "Instala el plugin, inicia sesión en Caretook cuando se te pida, elige el grupo de cuidado y acepta.",
          ask: "En un chat nuevo, escribe @ y elige Caretook. Hazlo otra vez en cada mensaje que lo necesite.",
        },
      },
    },
  },
} satisfies Translation<typeof connections>;
