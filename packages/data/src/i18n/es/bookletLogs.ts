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
        "Una hoja por cada evento de las próximas dos semanas: qué cambió desde la última visita, las preguntas por hacer y sus notas.",
      when: "{{day}} · {{time}}",
      with: "Con {{providers}}",
      notes: "Notas",
      questions: "Preguntas",
    },
    todos: {
      title: "Lista de tareas",
      purpose: "Las tareas abiertas para marcar a mano, con casillas para las nuevas.",
      marks:
        "¿Hiciste una? Rellena su cuadro Hecho y luego el cuadro bajo tus iniciales. Escribe las tareas nuevas en las casillas del final, cada una con su fecha.",
      guide: {
        done: "¿Hiciste una? <strong>Rellena su cuadro Hecho</strong> y luego el cuadro bajo tus iniciales. Si no está hecha, déjalo vacío.",
        new: "Una tarea nueva: escríbela en una casilla Tarea al final, y cuándo vence en la casilla Vence de al lado.",
      },
      columns: { todo: "Tarea", due: "Vence", done: "Hecho", doneBy: "Lo hizo" },
      doneByLegend: "Lo hizo:",
      dueAt: "{{day}} {{time}}",
      overdue: "Vencida · {{when}}",
      formerMember: "Miembro anterior",
    },
    sheet: {
      someoneElse: "Otra persona: déjalo vacío",
    },
    newTodos: {
      title: "Tareas nuevas",
      hint: "una en cada línea",
      todo: "Tarea",
      due: "Vence",
      dueHint: "una fecha, o vacío",
    },
    timeline: {
      title: "Cronología",
      back: "reverso",
      purpose:
        "Una hoja para anotar síntomas, dolor, mediciones, comida, bebida y notas durante el día, y los relevos de turno.",
      marks:
        "Usa una fila cada vez que revises: la fecha y la hora, y solo las partes que necesites. Rellena los cuadros pequeños, escribe un dígito en cada casilla alta y rellena el cuadro de quien lo escribió. Al final del turno, llena el cuadro de relevo.",
      guide: {
        front:
          "Una fila cada vez que revises: la fecha y la hora, y solo lo que necesites. Cuadro pequeño: <strong>rellénalo</strong>. Casilla alta: un dígito. Casilla ancha: escribe en ella.",
        back: "El reverso de la misma hoja: llénalo como el frente.",
        mistake: "¿Un error? Rellena el cuadro Anular fila y usa la fila siguiente.",
      },
      date: "Fecha",
      dateHint: "mes / día",
      needed: "necesaria",
      time: "Hora",
      am: "a.m.",
      pm: "p.m.",
      writtenBy: "Escribió",
      writtenByLegend: "Escrito por:",
      symptoms: "Síntomas",
      drawnSymptoms: {
        dizziness: "Mareo",
        nausea: "Náuseas",
        breath: "Falta de aire",
        swelling: "Hinchazón",
      },
      otherSymptom: "Otro síntoma",
      pain: "Dolor",
      painScale: "Dolor: 0 es sin dolor y 10 es el peor dolor imaginable.",
      vitals: "Signos",
      bloodPressure: "Presión arterial",
      bloodPressureHint: "alta / baja",
      temperature: "Temperatura",
      oxygen: "Oxígeno",
      sleep: "Sueño",
      sleepHint: "horas",
      other: "Otro",
      otherHint: "qué, número",
      nutrition: "Comida",
      food: "Comida o bebida",
      amount: "Cuánto tomó",
      amounts: { none: "Nada", all: "Todo" },
      calories: "Calorías",
      caloriesHint: "aproximadas",
      notes: "Notas",
      void: "Anular fila",
      handoff: {
        title: "Relevo de turno",
        from: "De",
        to: "Para",
        next: "Lo que la siguiente persona necesita saber",
      },
    },
    asNeeded: {
      title: "Dosis según sea necesario",
      purpose:
        "Un registro de cada dosis según sea necesario y de si ayudó, debajo del intervalo y el límite en 24 horas de cada medicamento.",
      marks:
        "Escribe una fila por cada dosis según sea necesario que se dio: la fecha y la hora, el medicamento, la dosis, el motivo y tus iniciales. Después, marca si ayudó.",
      none: "No hay medicamentos según sea necesario",
      columns: {
        time: "Hora de la dosis",
        medicine: "Medicamento",
        dose: "Dosis",
        reason: "Motivo",
        helped: "¿Ayudó?",
      },
      helped: { yes: "Sí", "a-little": "Un poco", no: "No" },
    },
  },
} satisfies Translation<typeof bookletLogs>;
