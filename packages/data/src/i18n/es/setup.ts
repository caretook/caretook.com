import type { setup } from "../en/setup";
import type { Translation } from "../namespace";

export default {
  ns: "setup",
  reviewed: false,
  text: {
    meta: { setup: "Configuración inicial", welcome: "Te damos la bienvenida" },
    steps: {
      providers: {
        label: "Contactos",
        title: "¿Quién ayuda con el cuidado de {{name}}?",
        description:
          "Médicos, clínicas, farmacias y cualquier otra persona. Los medicamentos y las visitas pueden vincularse a ellos.",
      },
      profile: {
        label: "Afecciones",
        title: "Afecciones",
        description: "Lo que debe saber todo el que ayuda a {{name}}.",
      },
      medications: {
        label: "Medicamentos",
        title: "Medicamentos",
        description: "Lo que toma {{name}} y cuándo.",
      },
      period: {
        label: "Período de cuidado",
        title: "¿Dónde se está dando el cuidado de {{name}}?",
        description: "En casa, en un hospital o en otro lugar.",
      },
    },
    progress: { label: "Pasos de la configuración", step: "Paso {{at}} de {{total}}", done: "(listo)" },
    frame: {
      later: "Omitir por ahora",
      next: "Siguiente",
      nextStep: "Siguiente: {{step}}",
    },
    add: {
      provider: "Agregar un contacto",
      medication: "Agregar un medicamento",
      period: "Agregar un período de cuidado",
    },
    added: {
      title: "Agregados",
      providers: "Contactos agregados",
      medications: "Medicamentos agregados",
      more: "y {{count}} más",
    },
    welcome: {
      title: "Te damos la bienvenida al grupo de cuidado de {{name}}",
      invite: "Invitar a alguien",
      settings: "Ajustes del grupo",
    },
    allergies: {
      title: "Alergias",
      add: "Agregar<hidden> una alergia</hidden>",
      clear: "Borrar<hidden> Sin alergias conocidas</hidden>",
    },
    conditions: {
      title: "Afecciones",
      add: "Agregar<hidden> una afección</hidden>",
      clear: "Borrar<hidden> Sin afecciones conocidas</hidden>",
      noActive: "No hay afecciones activas.",
      past: "Pasadas",
      medications: "Medicamentos para esta afección",
      gone: "Se eliminó esta afección.",
      sheet: {
        title: "Afección",
        add: "Agregar una afección",
        addFor: "Agregar una afección de {{name}}",
        edit: "Editar {{name}}",
        editFallback: "Editar afección",
      },
      view: {
        status: "Estado",
        since: "Desde",
        ended: "Terminó",
        notRecorded: "Sin registrar",
        note: "Nota",
        markResolved: "Marcar como resuelta",
        markActive: "Volver a marcar como activa",
        confirmTitle: "¿Eliminar {{name}}?",
        confirmActive:
          "Solo por un error: se quita del perfil para todos. Si ya terminó, mejor márcala como resuelta.",
        confirmPast: "Solo por un error: se quita del perfil para todos, también de las pasadas.",
        warning: "Se borra para todos lo que decía su historial.",
        warningDetail:
          "Cada cambio en la cronología pierde lo que decía. Deshacer lo recupera todo, pero solo en este dispositivo y solo hasta que se recargue la app.",
      },
      form: {
        name: "Afección",
        nameExample: "p. ej., presión arterial alta",
        noSuggestions: "Sin sugerencias: sigue escribiendo para usar tus propias palabras",
        sinceYear: "Año en que empezó",
        sinceMonth: "Mes en que empezó",
        endYear: "Terminó: año",
        yearExample: "p. ej., 2015",
        month: "Mes",
        noMonth: "Sin mes",
        note: "Nota",
        noteExample: "p. ej., controlada con dieta",
        diagnosedBy: "Diagnóstico de",
        managedBy: "A cargo de",
        managersChips: "Contactos a cargo",
        addManager: "Agregar un contacto a cargo",
        searchProviders: "Buscar entre los contactos del grupo",
        noProviders: "Ningún contacto coincide",
        noOtherProviders: "Ningún otro contacto coincide",
        status: "Estado",
        active: "Activa",
        resolved: "Pasada (resuelta)",
        submit: "Agregar afección",
      },
      undo: { deleted: "Se eliminó: {{name}}" },
    },
    app: {
      title: "Primero descarga la app de Caretook",
      line: "Configurar el grupo de {{name}} es más rápido ahí, y también cada día después. Tu cuenta es la misma.",
      lineComputer:
        "Configurar el grupo de {{name}} es más rápido en tu teléfono, y también cada día después. Tu cuenta es la misma.",
      readyTitle: "El grupo de {{name}} está listo. Ahora llévalo en el bolsillo.",
      readyLine: "Todo lo que acabas de agregar te espera en la app.",
      reasons: {
        scan: {
          title: "Escanea en vez de escribir",
          line: "Apunta la cámara a un frasco de pastillas, una lista de medicamentos o una hoja del equipo de cuidado.",
        },
        reminders: {
          title: "Recordatorios que te llegan",
          line: "Cuando toca una dosis o una visita.",
        },
        offline: {
          title: "Funciona sin señal",
          line: "En la sala de espera, el sótano, el auto.",
        },
      },
      code: {
        title: "Apunta aquí la cámara de tu teléfono",
        line: "Abre la tienda en tu teléfono.",
        label: "Un código que abre la página de la app en la tienda de tu teléfono",
      },
      appStore: "Descárgalo en el App Store",
      googlePlay: "Descargar en Google Play",
      notNow: {
        browser: "Ahora no, configurar en el navegador",
        computer: "Ahora no, configurar en esta computadora",
        timeline: "Ahora no, ir a la cronología",
      },
      scans: "La app escanea una lista con la cámara.",
      get: "Descargar la app",
    },
    install: {
      title: "Pon Caretook en tu pantalla de inicio",
      intro: "Caretook se abre desde tu pantalla de inicio como cualquier otra app.",
      button: "Instalar",
      nothing: "No hay nada que hacer aquí: continúa con Siguiente.",
      ios: {
        share: "Toca Compartir en tu navegador (puede estar en el menú …).",
        choose: "Elige Agregar a inicio.",
        add: "Toca Agregar.",
      },
      chrome: {
        more: "Toca Más (⋮) junto a la barra de direcciones.",
        choose: "Elige Instalar y crear acceso directo y luego Instalar.",
        follow: "Sigue los pasos en la pantalla.",
      },
      // Samsung Internet's, Edge's and Firefox's own labels, from each browser's help.
      samsung: {
        menu: "Toca el menú (☰) en la parte inferior de la pantalla.",
        add: "Elige Añadir página a.",
        home: "Elige Pantalla de inicio.",
      },
      edge: {
        menu: "Toca el menú (…) en la parte inferior de la pantalla.",
        add: "Elige Añadir al teléfono.",
        follow: "Sigue los pasos en la pantalla.",
      },
      firefox: {
        menu: "Toca el menú (⋮) junto a la barra de direcciones.",
        add: "Elige Añadir app a la pantalla de inicio.",
        confirm: "Toca Añadir.",
      },
      menu: {
        open: "Abre el menú de tu navegador.",
        choose: "Elige la opción para instalar la app o agregarla a tu pantalla de inicio.",
      },
    },
  },
} satisfies Translation<typeof setup>;
