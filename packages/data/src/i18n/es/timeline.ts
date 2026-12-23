import type { timeline } from "../en/timeline";
import type { Translation } from "../namespace";

export default {
  ns: "timeline",
  reviewed: false,
  text: {
    title: "Cronología",
    back: { today: "Volver a hoy", anotherDay: "Ir a otro día" },
    day: {
      changePeriod: "Cambiar el período de cuidado",
      summary: "Resumen del día: {{summary}}",
    },
    summary: {
      week: { up: "más alto que la semana pasada", down: "más bajo que la semana pasada" },
      unusual: { up: "inusualmente alto", down: "inusualmente bajo" },
      lines: {
        vitals: "Signos vitales",
        symptoms: "Síntomas",
        events: "Eventos",
        loggedBy: "Registrado por",
      },
      times: "{{vital}} ×{{count}}",
      withValue: "{{head}} {{value}}",
      withType: "{{head}} tipo {{type}}",
      newSymptom: "{{what}} (nuevo)",
    },
    newer: { loading: "Cargando registros más recientes…", show: "Mostrar registros más recientes" },
    pass: {
      hide: "Ocultar medicamentos",
      show_one: "Mostrar medicamento",
      show_many: "Mostrar medicamentos",
      show_other: "Mostrar medicamentos",
      edit: "Editar el registro de {{name}} a las {{time}}",
      editUnnamed: "Editar el registro de medicamentos a las {{time}}",
      actions: "Acciones del registro de {{name}} a las {{time}}",
      actionsUnnamed: "Acciones del registro de medicamentos a las {{time}}",
      label: "Registro de {{name}} a las {{time}}",
      labelUnnamed: "Registro de medicamentos a las {{time}}",
      deleted: "Registro de {{name}} eliminado",
      deletedUnnamed: "Registro de medicamentos eliminado",
    },
    empty: { today: "Todavía no hay nada registrado hoy.", add: "Agregar un registro" },
    symptomsShowAll: "Mostrar todos los síntomas",
    liveEntry: "Registro",
    today: {
      yourNext: "Tu próximo: {{role}} · {{title}} · {{when}}",
      yourNextNoRole: "Tu próximo: {{title}} · {{when}}",
      yourNextAll: "Ver todo lo tuyo en el Planificador",
      need_one: "{{role}}: se necesita a alguien · {{count}} evento",
      need_many: "{{role}}: se necesita a alguien · {{count}} eventos",
      need_other: "{{role}}: se necesita a alguien · {{count}} eventos",
      needSomeone_one: "Se necesita a alguien · {{count}} evento",
      needSomeone_many: "Se necesita a alguien · {{count}} eventos",
      needSomeone_other: "Se necesita a alguien · {{count}} eventos",
      needAll: "Ver los eventos a los que les falta alguien en el Planificador",
    },
  },
} satisfies Translation<typeof timeline>;
