import type { consents } from "../en/consents";
import type { Translation } from "../namespace";

export default {
  ns: "consents",
  reviewed: false,
  text: {
    join: "Entiendo que este grupo de cuidado comparte conmigo la información de salud de la persona a su cuidado: su cronología, notas, signos vitales, medicamentos y contactos. La mantendré en privado y la usaré solo para ayudar con su cuidado.",
    attestation:
      "La persona a nuestro cuidado (o quien habla en su nombre) aceptó compartir su información de salud con esta persona.",
    calendarDetails:
      "Incluir títulos, lugares y nombres de contactos en mis correos de recordatorio, mi suscripción de calendario y Google Calendar. Esos datos llegan entonces a mi bandeja de entrada y a mi proveedor de calendario, según sus términos. Las notas nunca salen de Caretook.",
    connector:
      "Entiendo que al conectar se envía la información que puedo ver en los grupos de cuidado que marque al asistente de IA que elegí, según los términos de esa empresa: de cada grupo, la cronología, las notas, los signos vitales, los medicamentos, los eventos, las tareas, los períodos de cuidado y las etiquetas; los contactos, con los teléfonos, las direcciones y los sitios web de médicos, consultorios, farmacias y laboratorios; los nombres y roles de los miembros; los nombres de los contactos de emergencia de fuera del grupo y su relación con la persona; y el nombre, la edad, los pronombres, el idioma, la ciudad y el estado donde vive y el perfil médico de la persona a su cuidado, incluidas las alergias, las afecciones, el tipo de sangre, las indicaciones de reanimación y las notas para quienes ayudan; y, donde un propietario del grupo lo permita, la lista de los archivos que puedo ver y las imágenes que haya entre ellos, pero nunca los archivos guardados como identificación o tarjeta del seguro. Los datos de contacto de los miembros, de la persona a su cuidado y de los contactos de emergencia no se envían, salvo que alguien los haya escrito en una nota u otro texto, o que aparezcan en una imagen. Puedo desconectarlo de cualquiera de los grupos en cualquier momento.",
    legal: {
      agree:
        "Tengo 13 años o más y, si tengo menos de 18, mi padre, mi madre o mi tutor también está de acuerdo. Acepto los <terms>Términos</terms>, la <privacy>Política de privacidad</privacy> y la <healthDataPrivacy>Política de privacidad de datos de salud del consumidor</healthDataPrivacy>.",
      documents: {
        terms: "Términos",
        privacy: "Política de privacidad",
        healthDataPrivacy: "Política de privacidad de datos de salud del consumidor",
      },
    },
  },
} satisfies Translation<typeof consents>;
