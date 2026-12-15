import { defineNamespace } from "../namespace";

// The timeline's Today card and easy mode.
export const timelineToday = defineNamespace("timelineToday", {
  // The control that flips this device between the full timeline and easy mode.
  toggle: { full: "Full app", easy: "Easy mode" },
  // Easy mode's page header: the word before today's date.
  header: { today: "Today" },
  // Easy mode's Upcoming block: the passes due now.
  now: {
    heading: "Upcoming",
    dueList: "Due now",
    overdueLine: "Overdue: {{pass}} · {{medications}}",
    dueLine: "Due now: {{pass}} · {{medications}}",
  },
  // Easy mode's opened list of what comes next.
  next: { list: "Next upcoming", seeAll: "See all" },
  tiles: { label: "Log something", choose: "Choose the tiles" },
  todos: { heading: "My todos", seeAll: "See all", seeAllCount: "See all {{count}} todos" },
  removeLast: "Remove my last entry",
  // The banner for a note or event others are writing in.
  live: {
    region: "Live now",
    more: "+{{count}} more",
    join: "Join",
    joinTitle: "Join {{title}}",
  },
  // The Today card above the full timeline.
  card: {
    heading: "Today",
    latestVitals: "Latest vitals:",
    seeAllPlanner: "See all in Planner",
    seeAllTodos: "See all todos",
    seeAllMedications: "See all medications",
    openNext: "{{text}}: open {{title}}",
    openDose: "{{title}}: open the Dose sheet",
    givenAll: "Given all",
  },
  // One row of the card: its end links and what its status says to screen readers.
  row: {
    seeAll: "See all",
    showAll: "Show all",
    showLess: "Show less",
    status: { error: "Urgent", warning: "Needs attention", info: "Coming up soon" },
  },
  // The collapsed card's one line.
  summary: {
    overdue: "{{count}} overdue",
    soon: "{{count}} due soon",
    event_one: "{{count}} event",
    event_other: "{{count}} events",
    meds: "Meds {{time}}",
    todoToday_one: "{{count}} todo today",
    todoToday_other: "{{count}} todos today",
  },
});
