import type { booklet } from "../en/booklet";
import type { Translation } from "../namespace";

export default {
  ns: "booklet",
  reviewed: false,
  text: {
    setup: {
      meta: "Libreta de cuidado",
      back: "Perfil",
      title: "Libreta de cuidado",
      pagesToPrint: "Páginas para imprimir",
      selectAll: "Seleccionar todo",
      unselectAll: "Quitar la selección",
      print: "Imprimir",
      nonePicked: "No hay páginas marcadas para imprimir.",
    },
    header: {
      printed: "Impreso el {{date}}",
    },
    pages: {
      cover: {
        title: "Portada",
        purpose: "Qué hay en esta libreta, cómo marcar cada página y cómo devolver las hojas llenas.",
      },
      front: {
        title: "Perfil",
        purpose:
          "Quién es: cumpleaños, estado de código, alergias, afecciones y la nota para quienes ayudan.",
      },
      routine: {
        title: "Rutina diaria",
        purpose: "Las comidas, cómo se desplaza, el sueño, lo que le gusta y lo que no, según su perfil.",
      },
      medications: {
        title: "Lista de medicamentos",
        purpose:
          "Los medicamentos actuales con quien los receta, los suspendidos hace poco y a quién llamar, debajo de las alergias.",
      },
      weekly: {
        title: "Tabla semanal de medicamentos",
        purpose:
          "La tabla de esta semana para tener junto a la cama: una casilla por cada dosis para marcarla al darla.",
        marks: "Marca cada dosis con D (dada), O (omitida) o R (rechazada) y escribe tus iniciales.",
      },
      emergency: {
        title: "Hoja de emergencia",
        purpose:
          "Para una emergencia: estado de código, a quién llamar, seguro, medicamentos, alergias y el equipo de cuidado.",
      },
      providers: {
        title: "Profesionales de salud",
        purpose: "Quién lo atiende: la especialidad, los teléfonos y la dirección de cada profesional.",
      },
      contacts: {
        title: "Contactos del equipo de cuidado",
        purpose:
          "A quién llamar: el orden de emergencia, el equipo de cuidado, los profesionales con números fuera de horario y las farmacias.",
      },
      medicationChanges: {
        title: "Cambios de medicamentos",
        purpose: "Filas para anotar cambios de medicamentos, para que un miembro los confirme en Caretook.",
        marks:
          "Anota cada cambio en su propia fila y marca Nuevo, Cambiado o Suspendido. Un miembro de Caretook confirma cada cambio en la app antes de que cuente.",
      },
    },
    cover: {
      inBooklet: "Qué hay en esta libreta",
      readOnly: "Solo lectura",
      photosTitle: "Cómo devolver las hojas",
      photoSteps: {
        flat: "Una hoja por foto, sobre una superficie plana y con buena luz.",
        whole: "Que toda la página quepa en la foto, con el título y la fecha de impresión legibles.",
        give: "Entrega las fotos a un miembro de Caretook. Su IA conectada agrega solo lo que es nuevo.",
      },
    },
    front: {
      name: "Nombre",
      preferredName: "Nombre preferido",
      birthday: "Cumpleaños",
      notRecorded: "Sin registrar",
      birthdayAge: "{{born}} · {{age}}",
      noteForHelpers: "Nota para quienes ayudan",
    },
    routine: {
      nothingRecorded: "Todavía no hay nada registrado.",
    },
    providers: {
      none: "Todavía no hay profesionales de salud.",
      past: "Anterior",
    },
    contacts: {
      none: "Todavía no hay contactos.",
      member: "Miembro",
      primary: "Contacto principal",
      afterHours: "Fuera de horario",
      sections: {
        callFirst: "Llamar primero",
        careTeam: "Equipo de cuidado",
        providers: "Profesionales a quienes llamar",
        pharmacies: "Farmacias",
      },
    },
    writeIn: {
      date: "Fecha",
      change: "Cambio",
      medicine: "Medicamento y concentración",
      dose: "Dosis y cuándo",
      orderedBy: "Quién lo indicó",
      initials: "Iniciales",
      time: "Hora",
      done: "Listo",
      changeKinds: {
        new: "Nuevo",
        changed: "Cambiado",
        stopped: "Suspendido",
      },
    },
  },
} satisfies Translation<typeof booklet>;
