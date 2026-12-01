import type { consents } from "../en/consents";
import type { Translation } from "../namespace";

export default {
  ns: "consents",
  reviewed: false,
  text: {
    join: "Entiendo que este grupo de cuidado comparte conmigo la información de salud de la persona a su cuidado: su cronología, notas, signos vitales, medicamentos y profesionales de salud. La mantendré en privado y la usaré solo para ayudar con su cuidado.",
    attestation:
      "La persona a nuestro cuidado (o quien habla en su nombre) aceptó compartir su información de salud con esta persona.",
    shared: {
      timeline: "Cronología",
      notes: "Notas",
      vitals: "Signos vitales",
      medications: "Medicamentos",
      providers: "Profesionales de salud",
    },
    calendarDetails:
      "Incluir títulos, lugares y profesionales de salud en mis correos de recordatorio, mi suscripción de calendario y Google Calendar. Esos datos llegan entonces a mi bandeja de entrada y a mi proveedor de calendario, según sus términos. Las notas nunca salen de Caretook.",
    connector:
      "Entiendo que al conectar se envía la información que puedo ver en los grupos de cuidado que marque (de cada grupo: la cronología, las notas, los signos vitales, los medicamentos, las citas, las tareas, los profesionales de salud, las etiquetas y el perfil médico de la persona a su cuidado, incluidas las alergias y las condiciones médicas, pero no los datos de contacto de nadie) al asistente de IA que elegí, según los términos de esa empresa. Puedo desconectarlo de cualquiera de ellos en cualquier momento.",
    legal: {
      agree:
        "Tengo 18 años o más y acepto los <terms>Términos</terms>, la <privacy>Política de privacidad</privacy> y la <healthDataPrivacy>Política de privacidad de datos de salud del consumidor</healthDataPrivacy>.",
      documents: {
        terms: "Términos",
        privacy: "Política de privacidad",
        healthDataPrivacy: "Política de privacidad de datos de salud del consumidor",
      },
    },
  },
} satisfies Translation<typeof consents>;
