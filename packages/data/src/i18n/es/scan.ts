import type { scan } from "../en/scan";
import type { Translation } from "../namespace";

export default {
  ns: "scan",
  reviewed: false,
  text: {
    starting: "Iniciando la cámara…",
    looking: "Buscando palabras…",
    read_one: "{{count}} campo leído",
    read_many: "{{count}} campos leídos",
    read_other: "{{count}} campos leídos",
    readingFile: "Leyendo el archivo…",
    sorting: "Llenando el formulario…",
    notReadYet: "sin leer todavía",
    isRead: "leído",
    inDoubt: "leído, pero con dudas",
    done: "Listo",
    startOver: "Empezar de nuevo",
    cancel: "Cancelar",
    file: "Foto o PDF",
    camera: "Usar la cámara",
    firstPages: "Se leyeron las primeras {{read}} de {{pages}} páginas.",
    noWords: "No se encontraron palabras en ese archivo. Prueba con una foto más nítida.",
    unreadable: "No se pudo leer ese archivo. Prueba con otro.",
    denied:
      "Caretook no puede usar la cámara. Actívala en la configuración de tu teléfono, o usa una foto o un PDF.",
    restricted: "Este teléfono no permite usar la cámara. Puedes usar una foto o un PDF.",
    failed: "La cámara se detuvo. Empieza de nuevo, o usa una foto o un PDF.",
    left: "El escaneo se detuvo cuando saliste de la app. Empieza de nuevo cuando quieras.",
    settings: "Abrir la configuración",
    mark: { scanned: "Escaneado: revísalo", proposed: "Propuesto: revísalo", doubt: "Con dudas: revísalo" },
    notice: {
      title: "Tu teléfono lee la etiqueta.",
      body: "La imagen y las palabras se quedan en este teléfono hasta que guardes. La lectura la hace el lector de Google, que le envía a Google datos de uso, como el modelo de tu teléfono y la velocidad de lectura. Nunca la imagen ni las palabras.",
      start: "Empezar a escanear",
      privacy: "Privacidad",
    },
    label: {
      button: "Escanear etiqueta",
      title: "Escanear etiqueta",
      how: "Usa un fondo liso, sin otras palabras a la vista. Gira el frasco despacio, o pon la copia impresa sobre una superficie plana.",
      nameRead: "Se leyó “{{text}}”. ¿Es uno de estos?",
      nameReadOnly: "Se leyó “{{text}}”. Escribe el nombre si no es correcto.",
      picks: "Nombres de medicamentos más parecidos",
    },
  },
} satisfies Translation<typeof scan>;
