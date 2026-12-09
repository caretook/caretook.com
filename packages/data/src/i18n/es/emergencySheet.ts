import type { emergencySheet } from "../en/emergencySheet";
import type { Translation } from "../namespace";

export default {
  ns: "emergencySheet",
  reviewed: false,
  text: {
    header: {
      title: "Información de emergencia",
      notRecorded: "Sin registrar",
      born: "Fecha de nacimiento: {{date}}",
      printed: "Impreso el {{date}}",
      empty: "Todavía no hay nada más registrado.",
    },
    sections: {
      basics: "Datos básicos",
      note: "Nota para los ayudantes",
      contact: "Dirección y teléfonos",
      insurance: "Seguro médico",
      emergency: "Contactos de emergencia",
      medications: "Medicamentos actuales",
      allergies: "Alergias",
      conditions: "Afecciones",
      careTeam: "Equipo de cuidado",
    },
    insurance: {
      memberId: "ID de miembro {{id}}",
      group: "Grupo {{number}}",
    },
    emergency: {
      primary: "Contacto principal",
    },
  },
} satisfies Translation<typeof emergencySheet>;
