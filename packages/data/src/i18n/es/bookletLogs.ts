import type { bookletLogs } from "../en/bookletLogs";
import type { Translation } from "../namespace";

export default {
  ns: "bookletLogs",
  reviewed: false,
  text: {
    schedule: {
      title: "Horario",
      purpose: "Los medicamentos del día por ronda y los eventos de las próximas dos semanas por día.",
      medications: "Medicamentos",
      noMedications: "No hay medicamentos actuales.",
      everyFewHours: "Cada pocas horas",
      asNeeded: "Según sea necesario",
      events: "Eventos de los próximos {{days}} días",
      noEvents: "No hay eventos en los próximos {{days}} días.",
      with: "con {{providers}}",
    },
    visitNotes: {
      title: "Notas de visita",
      purpose:
        "Una hoja por cada evento de las próximas dos semanas: qué cambió desde la última visita, preguntas por hacer y espacio para las respuestas.",
      marks:
        "Escribe las respuestas debajo de cada pregunta y agrega las tuyas. Escribe cada cambio de medicamento en su propia fila y marca Nuevo, Cambiado o Suspendido; un miembro de Caretook lo confirma en la app. Escribe lo que sigue en Seguimiento.",
      when: "{{day}} · {{time}}",
      with: "Con {{providers}}",
      blank: { event: "Evento", when: "Día y hora", place: "Lugar", provider: "Profesional de salud" },
      question: "Pregunta",
      answer: "Respuesta",
      questions: "Preguntas",
      medicationChanges: "Cambios de medicamentos",
      followUps: "Seguimiento",
    },
    todos: {
      title: "Tareas",
      purpose: "Las tareas abiertas para marcar a mano, con líneas en blanco para las nuevas.",
      marks:
        "Marca la casilla cuando esté lista y escribe tus iniciales. Escribe las tareas nuevas en las líneas en blanco.",
      columns: { done: "Lista", todo: "Tarea", due: "Vence", who: "Quién", initials: "Iniciales" },
      dueAt: "{{day}} {{time}}",
      overdue: "Vencida · {{when}}",
      formerMember: "Miembro anterior",
    },
    timeline: {
      title: "Cronología",
      purpose:
        "Una hoja para anotar dolor, mediciones, comidas, líquidos y síntomas durante el día, y los relevos de turno.",
      marks:
        "Escribe una fila cada vez que revises: la hora, el dolor de 0 a 10, las mediciones, lo que se comió y se bebió, los síntomas y notas, y tus iniciales. Llena el cuadro de relevo al final del turno.",
      columns: {
        time: "Hora",
        pain: "Dolor (0–10)",
        temperature: "Temperatura",
        "blood-pressure": "Presión arterial",
        meals: "Comidas",
        fluids: "Líquidos",
        notes: "Síntomas y notas",
        initials: "Iniciales",
      },
      temperatureIn: "{{label}} ({{unit}})",
      key: {
        symptoms: "Síntomas",
        noSymptoms: "Todavía no hay: escribe cualquier síntoma en las notas.",
        pain: "Dolor",
        painScale: "0 es sin dolor y 10 es el peor dolor imaginable.",
        temperature: "Temperatura",
        unit: "En {{unit}}.",
      },
      handoff: {
        title: "Relevo de turno",
        from: "De",
        to: "Para",
        time: "Hora",
        next: "Lo que la siguiente persona necesita saber",
      },
    },
    asNeeded: {
      title: "Dosis según sea necesario",
      purpose:
        "Un registro de cada dosis según sea necesario y de si ayudó, debajo del intervalo y el límite diario de cada medicamento.",
      marks:
        "Escribe una fila por cada dosis según sea necesario que se dio: la fecha y la hora, el medicamento, la dosis, el motivo y tus iniciales. Después, marca si ayudó.",
      none: "No hay medicamentos según sea necesario",
      columns: {
        date: "Fecha",
        time: "Hora de la dosis",
        medicine: "Medicamento",
        dose: "Dosis",
        reason: "Motivo",
        helped: "¿Ayudó?",
        initials: "Iniciales",
      },
      helped: { yes: "Sí", "a-little": "Un poco", no: "No" },
    },
  },
} satisfies Translation<typeof bookletLogs>;
