import type { groupSettings } from "../en/groupSettings";
import type { Translation } from "../namespace";

export default {
  ns: "groupSettings",
  reviewed: false,
  text: {
    title: "Configuración del grupo",
    pages: {
      details: {
        label: "Detalles",
        description: "El nombre del grupo de cuidado, quién ve los archivos nuevos y sus datos",
      },
      members: { label: "Miembros", description: "Quién está en el grupo de cuidado y sus roles" },
      assistants: {
        label: "Asistentes",
        description: "Si los miembros pueden conectar su propio asistente de IA",
      },
      calendar: {
        label: "Calendario y recordatorios",
        description: "Tus correos de recordatorio, tu suscripción de calendario y lo que dicen",
      },
      tags: {
        label: "Etiquetas, síntomas y roles",
        description:
          "Las etiquetas del grupo, los síntomas que registra y lo que las personas pueden hacer en un evento",
      },
      recent: {
        label: "Acciones recientes",
        description: "Lo que hiciste en este dispositivo en la última media hora, con Deshacer",
      },
    },
    detailsTabs: { label: "Páginas de detalles", details: "Grupo", sharing: "Compartir", data: "Datos" },
    catalogTabs: "Páginas de etiquetas, síntomas y roles",
    details: {
      group: { title: "Grupo de cuidado", name: "Nombre" },
      recipient: {
        title: "Persona a tu cuidado",
        none: "Este grupo de cuidado aún no tiene una persona a su cuidado.",
        timeZone: "Zona horaria",
        timeZoneHelp: "Los horarios de los medicamentos siguen esta zona.",
        locationNote: "Cámbiala en <location>la ubicación de {{name}}</location>.",
        profileNote:
          "El nombre, la fecha de nacimiento y los detalles de {{name}} están en <profile>el perfil de {{name}}</profile>.",
      },
      easy: {
        title: "Botones del modo fácil",
        about: "El modo fácil muestra cuatro botones grandes que abren cada uno un formulario corto.",
        tiles: "Botones",
        picked: "Elegidos",
        shown: "Mostrados",
        tile: "Botón {{number}}",
        mode: {
          learned: "Aprendidos del uso",
          fixed: "Un conjunto fijo",
          custom: "Elegir cuatro",
        },
        help: {
          learned: "Las cuatro cosas que más se registraron en los últimos 30 días.",
          fixed: "Los mismos cuatro para todos. {{tiles}}.",
          custom: "Los cuatro que elijas.",
        },
      },
      files: {
        title: "Quién ve los archivos nuevos",
        about:
          "La opción inicial de quién puede ver un archivo cuando se agrega. Quien lo agrega puede elegir otro nivel, y se puede cambiar después en el archivo.",
        documents: "Documentos nuevos del perfil",
        entries:
          "Archivos nuevos en la cronología, los contactos, los medicamentos, los períodos de cuidado y las tareas",
      },
      outside: {
        title: "Lo que los miembros pueden enviar fuera de Caretook",
        explained:
          "Los miembros pueden elegir incluir títulos, lugares y nombres de contactos en sus propios correos de recordatorio, suscripciones de calendario y Google Calendar. Desactiva esto para que lo que sale de Caretook sea genérico para todos.",
        // store-build:
        explainedGoogleSoon:
          "Los miembros pueden elegir incluir títulos, lugares y nombres de contactos en sus propios correos de recordatorio, suscripciones de calendario y Google Calendar (próximamente). Desactiva esto para que lo que sale de Caretook sea genérico para todos.",
        // store-build end
        explainedNoGoogle:
          "Los miembros pueden elegir incluir títulos, lugares y nombres de contactos en sus propios correos de recordatorio y suscripciones de calendario. Desactiva esto para que lo que sale de Caretook sea genérico para todos.",
        label: "Permitir que los miembros incluyan detalles",
        on: "Los miembros pueden incluir detalles.",
        off: "Los detalles se mantienen privados para todos.",
      },
      delete: {
        title: "Eliminar el grupo de cuidado",
        explained:
          "Al eliminar el grupo de cuidado se borra todo lo que contiene para todos los miembros: la cronología, los medicamentos, los contactos, las tareas y la configuración. Los asistentes de los miembros dejan de funcionar, y los calendarios de Caretook, con todo lo que se haya escrito en ellos, se eliminan de las cuentas de Google que sigan conectadas. Esto no se puede deshacer.",
        deleting: "Eliminando…",
        confirmTitle: "¿Eliminar {{name}}?",
        typeName: "Escribe {{name}} para confirmar",
      },
      errors: {
        tooLong: "Usa {{max}} caracteres o menos.",
        enterName: "Escribe un nombre.",
        chooseZone: "Elige una zona horaria de la lista.",
        checkName: "Revisa el nombre del grupo de cuidado.",
        checkZone: "Revisa la zona horaria de la persona a tu cuidado.",
        chooseTileMode: "Elige cómo se escogen los botones.",
        pickFour: "Elige cuatro botones.",
        pickDifferent: "Elige cuatro botones distintos.",
      },
    },
    calendar: {
      offline:
        "Se necesita conexión para cargar esta configuración. Los cambios que hagas sin conexión esperan aquí hasta que la página se cargue otra vez con conexión y tu sesión iniciada.",
    },
    roles: {
      title: "Roles en eventos",
      section: "Configuración del grupo",
      about: "Lo que las personas pueden hacer en un evento.",
      list: "Roles en eventos",
      builtIn: "Predefinido",
      addedBy: "Agregado por {{name}}",
      addedByMember: "Agregado por un miembro",
      archived: "Archivado",
      used_one: "usado {{count}} vez",
      used_many: "usado {{count}} de veces",
      used_other: "usado {{count}} veces",
      archive: "Archivar {{name}}",
      unarchive: "Recuperar {{name}}",
      rename: "Cambiar el nombre de {{name}}",
      archivedToast: "Archivado: {{name}}",
      renameTitle: "Cambiar el nombre del rol",
      save: "Guardar",
      builtInName: "Ese es el nombre de un rol predefinido.",
    },
    recent: {
      title: "Acciones recientes",
      section: "Configuración del grupo",
      about: "Lo que hiciste en este dispositivo en los últimos 30 minutos. Puedes deshacer cada acción.",
      list: "Acciones recientes",
      empty:
        "No hay nada que deshacer aquí. Solo se muestra lo que hiciste en este dispositivo en los últimos 30 minutos.",
      justNow: "Ahora mismo",
      minutesAgo: "Hace {{minutes}} min",
      undoNamed: "Deshacer: {{action}}",
    },
  },
} satisfies Translation<typeof groupSettings>;
