import type { entryMembers } from "../en/entryMembers";
import type { Translation } from "../namespace";

export default {
  ns: "entryMembers",
  reviewed: false,
  text: {
    roles: {
      going: "Asiste",
      driver: "Conduce",
      with: "Acompaña",
      phoneSupport: "Apoyo por teléfono",
      gave: "Dio",
      assisted: "Ayudó",
      measured: "Midió",
      unknown: "Rol",
    },
    person: {
      you: "{{name}} (tú)",
      unnamed: "Miembro",
      former: "Exmiembro",
      someone: "Alguien",
    },
    line: {
      role: "{{role}}: {{names}}",
      gave: "Dado por {{names}}",
      measured: "Medido por {{names}}",
    },
    add: {
      label: "Agregar una persona",
      roles: "Agregar como",
      find: "Busca una persona: {{role}}",
      placeholder: "Busca miembros o escribe un nombre",
      noMatch: "Ningún miembro coincide",
      none: "No hay miembros para agregar: escribe un nombre",
      typed: "Agregar “{{name}}” (no está en el grupo)",
      notSaved: "No se pudo guardar este registro, así que no se agregó a nadie.",
    },
    need: {
      open: "{{role}}: se necesita a alguien",
      notSaved: "No se pudo guardar este evento, así que no se marcó nada como necesario.",
    },
    claim: {
      button: "Yo me encargo",
      label: "Yo me encargo: {{role}}",
      claimed: "Te toca a ti: {{role}}",
      released: "Ya no te toca a ti: {{role}}",
      failed: "No se pudo guardar. Inténtalo de nuevo.",
    },
    change: { button: "Cambiar", label: "Cambiar la persona: {{role}}" },
    reset: { button: "Restablecer", label: "Restablecer la persona: {{role}}" },
    remove: {
      label: "Quitar a {{name}} ({{role}})",
      removed: "Se quitó a {{name}}",
      confirmTitle: "¿Quitar a “{{name}}” ({{role}})?",
      confirmMessage: "Esto no se puede deshacer.",
      confirm: "Quitar",
    },
    sheet: {
      list: {
        title: "Personas",
        label: "Quiénes participan",
        provider: "Profesional de salud",
        remove: "Quitar a {{name}}",
        confirmTitle: "¿Quitar a “{{name}}”?",
      },
      search: {
        label: "Agrega un miembro, profesional o nombre",
        providers: "Profesionales de salud",
        newProvider: "Nuevo profesional de salud",
        addProvider: "Agregar “{{name}}” como profesional de salud",
        noMatch: "Nadie coincide",
        notSaved: "No se pudo guardar este registro, así que no se vinculó nada.",
      },
      roles: {
        button: "Rol",
        buttonLabel: "Rol: {{name}}",
        addTitle: "Agregar a {{name}}",
        title: "Roles de {{name}}",
        pick: "Roles (elige los que quieras)",
        fills: "{{role}}: se necesita a alguien y {{name}} se encarga.",
        add: "Agregar",
        save: "Guardar",
        back: "Volver",
      },
      needs: {
        title: "Roles necesarios",
        fill: "Asignar",
        fillLabel: "Asignar: {{role}}",
      },
    },
  },
} satisfies Translation<typeof entryMembers>;
