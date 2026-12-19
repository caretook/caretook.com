import type { setup } from "../en/setup";
import type { Translation } from "../namespace";

export default {
  ns: "setup",
  reviewed: false,
  text: {
    meta: { setup: "Configuración inicial", welcome: "Te damos la bienvenida" },
    steps: {
      providers: {
        label: "Profesionales de salud",
        title: "¿Quién ayuda con el cuidado de {{name}}?",
        description:
          "Médicos, clínicas, farmacias y cualquier otra persona. Los medicamentos y las visitas pueden vincularse a ellos.",
      },
      profile: {
        label: "Alergias y afecciones",
        title: "Alergias y afecciones",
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
      provider: "Agregar un profesional de salud",
      medication: "Agregar un medicamento",
      period: "Agregar un período de cuidado",
    },
    added: {
      title: "Agregados",
      providers: "Profesionales de salud agregados",
      medications: "Medicamentos agregados",
    },
    welcome: {
      title: "Te damos la bienvenida al grupo de cuidado de {{name}}",
      invite: "Invitar a alguien",
      settings: "Ajustes del grupo",
    },
    allergies: {
      title: "Alergias",
      edit: "Editar<hidden> alergias</hidden>",
      add: "Agregar<hidden> alergias</hidden>",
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
        sinceYear: "Desde: año",
        endYear: "Terminó: año",
        yearExample: "p. ej., 2015",
        month: "Mes",
        noMonth: "Sin mes",
        note: "Nota",
        noteExample: "p. ej., controlada con dieta",
        diagnosedBy: "Diagnóstico de",
        managedBy: "A cargo de",
        managersChips: "Profesionales de salud a cargo",
        addManager: "Agregar un profesional de salud a cargo",
        searchProviders: "Buscar entre los profesionales de salud del grupo",
        noProviders: "Ningún profesional de salud coincide",
        noOtherProviders: "Ningún otro profesional de salud coincide",
        status: "Estado",
        active: "Activa",
        resolved: "Pasada (resuelta)",
        submit: "Agregar afección",
      },
      undo: { deleted: "Se eliminó: {{name}}" },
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
