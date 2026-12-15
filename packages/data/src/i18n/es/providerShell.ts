import type { providerShell } from "../en/providerShell";
import type { Translation } from "../namespace";

export default {
  ns: "providerShell",
  reviewed: false,
  text: {
    call: "Llamar a {{name}}",
    callNumber: "Llamar a {{name}}, {{label}}",
    text: "Enviar un mensaje de texto a {{name}}",
    textNumber: "Enviar un mensaje de texto a {{name}}, {{label}}",
    email: "Enviar un correo a {{name}}",
    map: "Abrir la dirección de {{name}} en mapas",
    website: "Abrir el sitio web de {{name}}",
    past: "Anterior",
    phone: {
      office: "Consultorio",
      mobile: "Celular",
      frontDesk: "Recepción",
      nurseLine: "Línea de enfermería",
      afterHours: "Fuera de horario",
      refills: "Resurtidos",
      fax: "Fax",
    },
  },
} satisfies Translation<typeof providerShell>;
