import { defineNamespace } from "../namespace";

// The booklet's schedule, visit notes, todos, timeline and as-needed log pages.
export const bookletLogs = defineNamespace("bookletLogs", {
  schedule: {
    title: "Schedule",
    purpose: "The day's medications by Med time, and the Events of the next two weeks by day.",
    medications: "Medications",
    noMedications: "No current medications.",
    everyFewHours: "Every few hours",
    asNeeded: "As needed",
    events: "Events, next {{days}} days",
    noEvents: "No Events in the next {{days}} days.",
    with: "with {{providers}}",
  },
  visitNotes: {
    title: "Visit notes",
    purpose:
      "A sheet for each Event in the next two weeks: what's changed since the last visit, questions to ask and room for answers.",
    marks:
      "Write answers under each question and add your own. Write each medication change on its own row and tick New, Changed or Stopped; a Caretook member confirms it in the app. Write what happens next under Follow-ups.",
    // An Event's day and its time, on one line.
    when: "{{day}} · {{time}}",
    with: "With {{providers}}",
    // A blank sheet's lines to fill in by hand.
    blank: { event: "Event", when: "Day and time", place: "Place", provider: "Provider" },
    question: "Question",
    answer: "Answer",
    questions: "Questions",
    medicationChanges: "Medication changes",
    followUps: "Follow-ups",
  },
  todos: {
    title: "Todos",
    purpose: "The open todos to tick off by hand, with blank lines for new ones.",
    marks: "Tick the box when it's done and add your initials. Write new todos on the blank lines.",
    columns: { done: "Done", todo: "Todo", due: "Due", who: "Who", initials: "Initials" },
    // A due day and its time.
    dueAt: "{{day}} {{time}}",
    overdue: "Overdue · {{when}}",
    formerMember: "Former member",
  },
  timeline: {
    title: "Timeline",
    purpose:
      "A sheet to write down pain, readings, meals, fluids and symptoms through the day, and shift handoffs.",
    marks:
      "Write one row each time you check in: the time, pain from 0 to 10, any readings, what was eaten and drunk, symptoms and notes, and your initials. Fill in the handoff box at the end of a shift.",
    columns: {
      time: "Time",
      pain: "Pain (0–10)",
      temperature: "Temperature",
      "blood-pressure": "Blood pressure",
      meals: "Meals",
      fluids: "Fluids",
      notes: "Symptoms and notes",
      initials: "Initials",
    },
    temperatureIn: "{{label}} ({{unit}})",
    key: {
      symptoms: "Symptoms",
      noSymptoms: "None yet: write any symptom in the notes.",
      pain: "Pain",
      painScale: "0 is no pain, 10 is the worst pain imaginable.",
      temperature: "Temperature",
      unit: "In {{unit}}.",
    },
    handoff: {
      title: "Shift handoff",
      from: "From",
      to: "To",
      time: "Time",
      next: "What the next person needs to know",
    },
  },
  asNeeded: {
    title: "As-needed doses",
    purpose:
      "A log of each as-needed dose given and whether it helped, under each medicine's gap and daily limit.",
    marks:
      "Write one row for each as-needed dose given: the date and time, the medicine, the dose, why it was given and your initials. Later, tick whether it helped.",
    none: "No as-needed medications",
    columns: {
      date: "Date",
      time: "Time given",
      medicine: "Medicine",
      dose: "Dose",
      reason: "Reason",
      helped: "Helped?",
      initials: "Initials",
    },
    helped: { yes: "Yes", "a-little": "A little", no: "No" },
  },
});
