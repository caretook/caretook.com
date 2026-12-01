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
      label: "Se necesita",
      notSaved: "No se pudo guardar este evento, así que no se marcó nada como necesario.",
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
  },
} satisfies Translation<typeof entryMembers>;
