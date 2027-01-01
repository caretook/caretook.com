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
      "A sheet for each Event in the next two weeks: what's changed since the last visit, the questions to ask and its notes.",
    // An Event's day and its time, on one line.
    when: "{{day}} · {{time}}",
    with: "With {{providers}}",
    notes: "Notes",
    questions: "Questions",
  },
  todos: {
    title: "To-do list",
    purpose: "The open to-dos to mark off by hand, with boxes for new ones.",
    marks:
      "Did one? Fill in its Done square, then the square under your initials. Write new to-dos in the boxes at the foot, each with when it's due.",
    // The sheet's own lines, at its top.
    guide: {
      done: "Did one? <strong>Fill in its Done square</strong>, then the square under your initials. Not done: leave it empty.",
      new: "A new to-do: write it in a To-do box at the foot, and when it is due in the Due box beside it.",
      // Instead of `new`, on a sheet whose list goes on.
      newLater: "A new to-do: write it on the last sheet.",
    },
    columns: { todo: "To-do", due: "Due", done: "Done", doneBy: "Done by" },
    doneByLegend: "Done by:",
    // A due day and its time.
    dueAt: "{{day}} {{time}}",
    overdue: "Overdue · {{when}}",
    formerMember: "Former member",
  },
  // Said by every sheet to fill in with squares.
  sheet: {
    someoneElse: "Someone else: leave it empty",
    // Over the sheet's two scan codes, in small: which side of the paper, or which of a list's sheets.
    front: "Sheet · front",
    back: "Sheet · back",
    only: "Sheet",
    of: "Sheet · {{n}} of {{count}}",
  },
  // Boxes for new to-dos, on the to-do list and the Timeline sheet.
  newTodos: {
    title: "New to-dos",
    hint: "one on each line",
    todo: "To-do",
    due: "Due",
    dueHint: "a date, or leave it empty",
  },
  timeline: {
    title: "Timeline",
    back: "back",
    purpose:
      "A sheet to write down symptoms, pain, readings, food, drink and notes through the day, and shift handoffs.",
    marks:
      "Use one row each time you check in: the date and time, then only the parts you need. Fill in the small squares, write one digit in each tall box, and fill the square for whoever wrote it. At the end of a shift, fill in the handoff box.",
    // The sheet's own lines, at its top. Each prints on one line.
    guide: {
      front:
        "One row each time you check in: the date and time, then only the parts you need. A small square: <strong>fill it in</strong>. A tall box: one digit. A wide box: write in it.",
      back: "The back of the same sheet: fill it in like the front.",
      mistake: "Made a mistake? Fill in that row's Void this row square and use the next row.",
    },
    // Labels in the sheet's small boxes: each has little room.
    date: "Date",
    dateHint: "month / day",
    needed: "needed",
    time: "Time",
    am: "AM",
    pm: "PM",
    writtenBy: "Written by",
    writtenByLegend: "Written by:",
    symptoms: "Symptoms",
    // The symptoms a sheet has squares for until the person's own are logged.
    drawnSymptoms: {
      dizziness: "Dizziness",
      nausea: "Nausea",
      breath: "Shortness of breath",
      swelling: "Swelling",
    },
    otherSymptom: "Other symptom",
    pain: "Pain",
    painScale: "Pain: 0 is no pain, 10 is the worst pain imaginable.",
    vitals: "Vitals",
    bloodPressure: "Blood pressure",
    bloodPressureHint: "top / bottom",
    temperature: "Temperature",
    oxygen: "Oxygen",
    sleep: "Sleep",
    sleepHint: "hours",
    heartRate: "Heart rate",
    breathing: "Breathing rate",
    weight: "Weight",
    glucose: "Blood sugar",
    bowel: "Bowel movement",
    // Over a square, then beside a box for one digit: the Bristol type, on two lines.
    bowelHad: "had one",
    bowelType: "type 1–7",
    urine: "Urine output",
    // Beside the digits.
    perMinute: { heart: "bpm", breaths: "/min" },
    other: "Other",
    otherHint: "what, number",
    nutrition: "Nutrition",
    food: "Food or drink",
    amount: "How much they had",
    amounts: { none: "None", all: "All" },
    calories: "Calories",
    caloriesHint: "best guess",
    notes: "Notes",
    moreNotes: "More notes",
    void: "Void this row",
    handoff: {
      title: "Shift handoff",
      from: "From",
      to: "To",
      next: "What the next person needs to know",
    },
  },
  asNeeded: {
    title: "As-needed doses",
    purpose:
      "A log of each as-needed dose given and whether it helped, under each medicine's gap and 24-hour limit.",
    marks:
      "Write one row for each as-needed dose given: the date and time, the medicine, the dose, why it was given and your initials. Later, tick whether it helped.",
    none: "No as-needed medications",
    columns: {
      time: "Time given",
      medicine: "Medicine",
      dose: "Dose",
      reason: "Reason",
      helped: "Helped?",
    },
    helped: { yes: "Yes", "a-little": "A little", no: "No" },
  },
});
