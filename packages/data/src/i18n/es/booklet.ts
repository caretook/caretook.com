import type { booklet } from "../en/booklet";
import type { Translation } from "../namespace";

export default {
  ns: "booklet",
  reviewed: false,
  text: {
    setup: {
      meta: "Libreta de cuidado",
      back: "Volver",
      title: "Libreta de cuidado",
      pagesToPrint: "Páginas para imprimir",
      selectAll: "Seleccionar todo",
      unselectAll: "Quitar la selección",
      print: "Imprimir",
      nonePicked: "No hay páginas marcadas para imprimir.",
      printOnWeb: "Para imprimirla, abre Caretook en un navegador en caretook.com.",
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
        purpose:
          "Quién es: cumpleaños, estado de código, alergias, afecciones y la nota para quienes ayudan.",
      },
      routine: {
        purpose: "Las comidas, cómo se desplaza, el sueño, lo que le gusta y lo que no, según su perfil.",
      },
      medications: {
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
        purpose:
          "Para una emergencia: estado de código, a quién llamar, seguro, medicamentos, alergias y el equipo de cuidado.",
      },
      labResults: {
        title: "Resultados de laboratorio",
        purpose:
          "El último resultado de cada prueba en los últimos 12 meses, con el rango normal del informe.",
      },
      providers: {
        title: "Todos los contactos",
        purpose:
          "Todas las personas y los lugares guardados en Contactos: su especialidad, teléfonos y dirección.",
      },
      contacts: {
        title: "Contactos del equipo de cuidado",
        purpose:
          "A quién llamar: el orden de emergencia, el equipo de cuidado, los contactos con números fuera de horario y las farmacias.",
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
      birthdayAge: "{{born}} · {{age}}",
    },
    routine: {
      nothingRecorded: "Todavía no hay nada registrado.",
    },
    labResults: {
      none: "No hay resultados de laboratorio de los últimos 12 meses.",
    },
    providers: {
      none: "Todavía no hay contactos.",
    },
    contacts: {
      none: "Todavía no hay contactos.",
      sections: {
        callFirst: "Llamar primero",
        careTeam: "Equipo de cuidado",
        providers: "Contactos a los que llamar",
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
