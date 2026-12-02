import type { providers } from "../en/providers";
import type { Translation } from "../namespace";

export default {
  ns: "providers",
  reviewed: false,
  text: {
    title: "Profesionales de salud",
    directory: {
      add: "Agregar profesional de salud",
      search: "Buscar profesionales de salud",
      filter: "Filtrar profesionales de salud",
      type: "Tipo",
      allTypes: "Todos",
      tag: "Etiqueta",
      allTags: "Todas las etiquetas",
      all: "Todos los profesionales de salud",
      current: "Profesionales de salud actuales",
      past: "Profesionales de salud anteriores",
      count_one: "{{count}} profesional de salud",
      count_many: "{{count}} de profesionales de salud",
      count_other: "{{count}} profesionales de salud",
      empty: "Aún no hay profesionales de salud.",
      noMatch: {
        all: "Ningún profesional de salud coincide con “{{text}}”.",
        clinician: "Ningún profesional clínico coincide con “{{text}}”.",
        practice: "Ningún consultorio coincide con “{{text}}”.",
        pharmacy: "Ninguna farmacia coincide con “{{text}}”.",
        other: "Ningún otro contacto coincide con “{{text}}”.",
      },
      none: {
        all: "No hay profesionales de salud.",
        clinician: "No hay profesionales clínicos.",
        practice: "No hay consultorios.",
        pharmacy: "No hay farmacias.",
        other: "No hay otros contactos.",
      },
    },
    sheets: {
      add: "Agregar un profesional de salud",
      edit: "Editar {{name}}",
      deleted: "Se eliminó: {{name}}",
    },
    import: {
      from: "Importar de",
      search: "Buscar profesionales de salud en {{group}}",
      searchHint: "Busca por nombre, especialidad o consultorio",
      types: "Tipos de profesionales de salud",
      allTypes: "Todos",
      list: "Profesionales de salud en {{group}}",
      empty: "Aún no hay profesionales de salud en {{group}}.",
      noMatch: "Ningún profesional de salud coincide con “{{text}}”.",
      notOnDevice: "Ese grupo no está en este dispositivo.",
    },
    copy: {
      to: "Copiar a",
      failed: "No se pudo copiar. Vuelve a intentarlo.",
    },
    page: {
      actions: "Acciones de {{name}}",
      deleted: "Este profesional de salud se eliminó.",
      back: "Volver a los profesionales de salud",
      notes: "Notas",
      notesLabel: "Notas sobre {{name}}",
      notesHint:
        "Compartidas con el grupo de cuidado: dónde estacionar, por quién preguntar, todo lo que convenga saber.",
      notesHintViewer: "Compartidas con el grupo de cuidado. Puedes ver estas notas.",
    },
    contact: {
      title: "Contacto",
      phone: "Teléfono",
      text: "Mensaje de texto",
      email: "Correo electrónico",
      map: "Dirección",
      website: "Sitio web",
    },
    visits: {
      title: "Visitas",
      prepare: "Preparar una visita",
      next: "Próxima: {{title}}, {{when}}",
      none: "No hay ninguna visita próxima con {{name}}",
      noneHelp: "Agrega primero el evento: elige su día y luego prepáralo desde su página.",
      add: "Agregar un evento",
    },
    linked: {
      title: "Registros vinculados",
      empty:
        "Aún no hay notas ni eventos. Vincula a este profesional de salud desde la fila “Con” de una nota o un evento.",
      formerMember: "Alguien que ya no está en el grupo",
    },
    medications: {
      title: "Medicamentos",
      prescribes: "Lo receta",
      fills: "Lo surte",
      both: "Lo receta y lo surte",
    },
    conditions: {
      title: "Afecciones",
      diagnosed: "La diagnosticó",
      manages: "La trata",
      both: "La diagnosticó y la trata",
    },
  },
} satisfies Translation<typeof providers>;
