import { inArray } from "drizzle-orm";
import { getDb } from "../client";
import { entryTodoId, timelineEntryTodoSchema, todoSchema, userSchema } from "../schema";
import { nextTodoId } from "../../domain/appointments/todoRepeat";
import { appointmentIdIn } from "./appointments";
import { DEV_GROUP_ID, DEV_RECIPIENT_ID } from "./careGroups";
import { SEED_GROUPS as MEDICATION_GROUPS } from "./medications";
import { SEED_GROUPS as PROVIDER_GROUPS } from "./providers";
import { SECOND_GROUP_ID, SECOND_RECIPIENT_ID } from "./secondGroup";
import { addDays, localDate } from "../../domain/core/entryTiming";

// Fictional todos: for All the bells and whistles (assigned to member@,
// caretaker@ and viewer@, one to a typed-in "Aunt May", some unassigned;
// today, later and undated; two done; one overdue and gentle, as the marketing
// pictures show All the bells and whistles) and two for Lou's Family (one overdue).
// Placed by days from today in the recipients' zone (both Los Angeles).
// The last three link to a seeded provider, appointment and medication
// by their seeds' keys. Then the todo that
// replaced the pharmacy reminder, and a weekly repeating todo: last week's,
// done, and the open one it made (its id is `nextTodoId` of the chain).
// Then a todo with three subtasks: one done; one done by its
// own done subtask; and viewer@'s, the only open one, so ticking it finishes
// the parent (the `roundtrip` check). Last, some due today and tomorrow that
// nobody has yet, and Dr. Patel's visit with a full tree: steps done,
// assigned and open to anyone.
//
// Their own ids (…3f1d2be0… All the bells and whistles', …3f1d2be1… Lou's Family's),
// following list order: append only.

const TIME_ZONE = "America/Los_Angeles";
const DAY = 24 * 60 * 60 * 1000;

type Person = "member@example.com" | "caretaker@example.com" | "viewer@example.com";

export type SeedTodo = {
  title: string;
  /** Days from today (negative: past), in America/Los_Angeles; omit for no due date. */
  dueIn?: number;
  /** "HH:MM" on the due day. */
  dueTime?: string;
  assignee?: Person;
  /** A typed-in assignee outside the group. */
  assigneeName?: string;
  /** Key of the group's seeded person it's assigned to (`seeds/providers.ts`). */
  contact?: string;
  author: "member@example.com" | "caretaker@example.com";
  /** Done this many days ago, by `doneBy`. */
  doneDaysAgo?: number;
  doneBy?: Person;
  /** Keys of the group's seeded provider (`seeds/providers.ts`), appointment (`seeds/appointments.ts`) and medication (`seeds/medications.ts`). */
  provider?: string;
  event?: string;
  medication?: string;
  /**
   * Repeats weekly on the chain's first due day's weekday. The
   * chain's first todo says `true`; a later one names the first's title, and
   * takes its id from the chain (`nextTodoId`), not the list.
   */
  repeatsWeekly?: true | { after: string };
  /** A subtask: its parent's title, an earlier todo in the same group. */
  parent?: string;
};

const PATEL_VISIT = "Get ready for Dr. Patel's visit";

export const DEV_FAMILY_TODOS: SeedTodo[] = [
  {
    title: "Call the pharmacy about the refill",
    dueIn: 1,
    assignee: "caretaker@example.com",
    author: "member@example.com",
  },
  { title: "Fax the insurance form", dueIn: 4, author: "member@example.com" },
  {
    title: "Pick up the walker",
    dueIn: 0,
    dueTime: "17:00",
    assignee: "member@example.com",
    author: "caretaker@example.com",
  },
  { title: "Pick up groceries", dueIn: 0, assignee: "viewer@example.com", author: "member@example.com" },
  {
    title: "Drive Edie to physio",
    dueIn: 3,
    dueTime: "10:30",
    assigneeName: "Aunt May",
    author: "member@example.com",
  },
  { title: "Take the trash out", dueIn: 1, contact: "bob", author: "member@example.com" },
  {
    title: "Ask about the new tremor",
    dueIn: 6,
    assignee: "member@example.com",
    author: "caretaker@example.com",
  },
  { title: "Sort out the hearing aid batteries", author: "caretaker@example.com" },
  {
    title: "Book the eye appointment",
    dueIn: -4,
    assignee: "caretaker@example.com",
    author: "member@example.com",
    doneDaysAgo: 3,
    doneBy: "caretaker@example.com",
  },
  {
    title: "Water the plants",
    assignee: "viewer@example.com",
    author: "member@example.com",
    doneDaysAgo: 1,
    doneBy: "viewer@example.com",
  },
  // Linked todos.
  {
    title: "Ask Dr. Patel's office about the stress test",
    dueIn: 1,
    dueTime: "12:00",
    assignee: "member@example.com",
    author: "caretaker@example.com",
    provider: "patel",
  },
  {
    title: "Bring the blood pressure log",
    dueIn: 2,
    assignee: "caretaker@example.com",
    author: "member@example.com",
    event: "patel",
  },
  {
    title: "Refill Latanoprost",
    dueIn: 2,
    assignee: "viewer@example.com",
    author: "caretaker@example.com",
    medication: "latanoprost",
  },
  // The pharmacy reminder, as a todo.
  {
    title: "Call Cornerstone about the Latanoprost refill",
    dueIn: 3,
    dueTime: "09:00",
    assignee: "caretaker@example.com",
    author: "caretaker@example.com",
    provider: "cornerstone",
  },
  // A weekly repeating todo: last week's done, this week's open.
  {
    title: "Put the bins out",
    dueIn: -4,
    dueTime: "19:00",
    assignee: "member@example.com",
    author: "member@example.com",
    doneDaysAgo: 4,
    doneBy: "member@example.com",
    repeatsWeekly: true,
  },
  {
    title: "Put the bins out",
    dueIn: 3,
    dueTime: "19:00",
    assignee: "member@example.com",
    author: "member@example.com",
    repeatsWeekly: { after: "Put the bins out" },
  },
  // A todo with subtasks, the parent open while one is.
  {
    title: "Get ready for the knee follow-up",
    dueIn: 5,
    assignee: "member@example.com",
    author: "member@example.com",
  },
  {
    title: "Write down how the knee feels each day",
    assignee: "caretaker@example.com",
    author: "member@example.com",
    doneDaysAgo: 1,
    doneBy: "caretaker@example.com",
    parent: "Get ready for the knee follow-up",
  },
  {
    title: "Sort out the rehab paperwork",
    author: "member@example.com",
    doneDaysAgo: 2,
    doneBy: "member@example.com",
    parent: "Get ready for the knee follow-up",
  },
  {
    title: "Copy the insurance card",
    author: "member@example.com",
    doneDaysAgo: 2,
    doneBy: "member@example.com",
    parent: "Sort out the rehab paperwork",
  },
  {
    title: "Charge the phone and tablet",
    assignee: "viewer@example.com",
    author: "member@example.com",
    parent: "Get ready for the knee follow-up",
  },
  // The one gentle overdue todo (last, so the others' ids stay).
  {
    title: "Book the flu shot",
    dueIn: -1,
    assignee: "caretaker@example.com",
    author: "member@example.com",
  },
  // Today's and tomorrow's that need someone.
  { title: "Buy nightlight bulbs for the bathroom", dueIn: 0, author: "member@example.com" },
  { title: "Call June about Saturday afternoons", dueIn: 0, author: "caretaker@example.com" },
  {
    title: "Sit with Edie while Maria is out",
    dueIn: 1,
    dueTime: "13:00",
    author: "caretaker@example.com",
  },
  { title: "Return the large-print mysteries", dueIn: 1, author: "caretaker@example.com", event: "library" },
  // Dr. Patel's visit: the whole tree, linked to the event by its top todo.
  {
    title: PATEL_VISIT,
    dueIn: 2,
    assignee: "member@example.com",
    author: "member@example.com",
    event: "patel",
  },
  {
    title: "Put the papers together",
    dueIn: 1,
    assignee: "caretaker@example.com",
    author: "member@example.com",
    parent: PATEL_VISIT,
  },
  {
    title: "Print the medication list",
    dueIn: 1,
    assignee: "caretaker@example.com",
    author: "member@example.com",
    doneDaysAgo: 1,
    doneBy: "caretaker@example.com",
    parent: "Put the papers together",
  },
  {
    title: "Copy out this week's blood pressure readings",
    dueIn: 1,
    assignee: "caretaker@example.com",
    author: "member@example.com",
    parent: "Put the papers together",
  },
  {
    title: "Find the referral letter",
    dueIn: 1,
    author: "member@example.com",
    parent: "Put the papers together",
  },
  {
    title: "Write down our questions",
    dueIn: 1,
    assignee: "member@example.com",
    author: "member@example.com",
    doneDaysAgo: 1,
    doneBy: "member@example.com",
    parent: PATEL_VISIT,
  },
  { title: "Sort out the ride", dueIn: 2, author: "member@example.com", parent: PATEL_VISIT },
  {
    title: "Ask where to park near the door",
    dueIn: 1,
    assignee: "caretaker@example.com",
    author: "member@example.com",
    doneDaysAgo: 1,
    doneBy: "caretaker@example.com",
    parent: "Sort out the ride",
  },
  { title: "Find someone to drive", dueIn: 1, author: "member@example.com", parent: "Sort out the ride" },
  {
    title: "Put the walker in the car",
    dueIn: 2,
    author: "member@example.com",
    parent: "Sort out the ride",
  },
  { title: "Lay out her slip-on shoes", dueIn: 2, author: "caretaker@example.com", parent: PATEL_VISIT },
  // Given to a saved contact who has joined since: it's the member's.
  { title: "Drop off the spare house key", contact: "leo", author: "member@example.com" },
];

export const SECOND_GROUP_TODOS: SeedTodo[] = [
  { title: "Renew Lou's bus pass", dueIn: 2, assignee: "member@example.com", author: "member@example.com" },
  { title: "Return the library books", dueIn: -1, author: "member@example.com" },
];

const devTodoId = (index: number) =>
  `0b6f3c1e-5d1a-4c2e-9a77-3f1d2be0${String(1001 + index).padStart(4, "0")}`;
const secondTodoId = (index: number) =>
  `0b6f3c1e-5d1a-4c2e-9a77-3f1d2be1${String(1001 + index).padStart(4, "0")}`;

const GROUPS = [
  { groupId: DEV_GROUP_ID, recipientId: DEV_RECIPIENT_ID, todos: DEV_FAMILY_TODOS, id: devTodoId },
  { groupId: SECOND_GROUP_ID, recipientId: SECOND_RECIPIENT_ID, todos: SECOND_GROUP_TODOS, id: secondTodoId },
];

const providerIdIn = (groupId: string, key: string) => {
  const group = PROVIDER_GROUPS.find((g) => g.groupId === groupId);
  const index = group?.providers.findIndex((p) => p.key === key) ?? -1;
  if (!group || index < 0) throw new Error(`Seed todo links a missing provider: ${key}`);
  return group.providerId(index);
};

const medicationIdIn = (groupId: string, key: string) => {
  const group = MEDICATION_GROUPS.find((g) => g.groupId === groupId);
  const index = group?.medications.findIndex((m) => m.key === key) ?? -1;
  if (!group || index < 0) throw new Error(`Seed todo links a missing medication: ${key}`);
  return group.medicationId(index);
};

const RRULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Every seeded todo as a row, with people as emails (resolved when seeding). */
export const seedRows = (now: number) => {
  const today = localDate(now, TIME_ZONE);
  const dueOf = (todo: SeedTodo) => (todo.dueIn === undefined ? null : addDays(today, todo.dueIn));
  return GROUPS.flatMap(({ groupId, recipientId, todos, id }) => {
    /** A weekly todo's chain: its first todo's id, due day and rule (on that day's weekday). */
    const chainOf = (todo: SeedTodo, index: number) => {
      if (!todo.repeatsWeekly) return null;
      const repeat = todo.repeatsWeekly;
      const firstIndex =
        repeat === true
          ? index
          : todos.findIndex((t) => t.repeatsWeekly === true && t.title === repeat.after);
      const first = todos[firstIndex];
      const startsOn = first && dueOf(first);
      if (!startsOn) throw new Error(`Seed todo repeats with no first due day: ${todo.title}`);
      const weekday = RRULE_DAYS[new Date(`${startsOn}T12:00:00Z`).getUTCDay()];
      return {
        repeatId: id(firstIndex),
        repeatStartsOn: startsOn,
        repeatRule: `FREQ=WEEKLY;INTERVAL=1;BYDAY=${weekday}`,
      };
    };
    /** A subtask's parent: the id of the earlier todo with its title. */
    const parentOf = (todo: SeedTodo, index: number) => {
      if (!todo.parent) return null;
      const parentIndex = todos.findIndex((t) => t.title === todo.parent);
      if (parentIndex < 0 || parentIndex >= index)
        throw new Error(`Seed subtask has no earlier parent: ${todo.title}`);
      return id(parentIndex);
    };
    return todos.map((todo, index) => {
      const chain = chainOf(todo, index);
      const dueOn = dueOf(todo);
      return {
        id: chain && chain.repeatId !== id(index) && dueOn ? nextTodoId(chain.repeatId, dueOn) : id(index),
        groupId,
        recipientId,
        title: todo.title,
        assignee: todo.assignee ?? null,
        assigneeName: todo.assigneeName ?? null,
        contactId: todo.contact ? providerIdIn(groupId, todo.contact) : null,
        dueOn,
        dueTime: todo.dueTime ?? null,
        doneAt: todo.doneDaysAgo === undefined ? null : new Date(now - todo.doneDaysAgo * DAY).toISOString(),
        doneBy: todo.doneBy ?? null,
        providerId: todo.provider ? providerIdIn(groupId, todo.provider) : null,
        medicationId: todo.medication ? medicationIdIn(groupId, todo.medication) : null,
        linkedEventId: todo.event ? appointmentIdIn(groupId, todo.event) : null,
        repeatRule: chain?.repeatRule ?? null,
        repeatStartsOn: chain?.repeatStartsOn ?? null,
        repeatId: chain?.repeatId ?? null,
        parentId: parentOf(todo, index),
        author: todo.author,
      };
    });
  });
};

export const seed = async (now: number) => {
  const db = getDb();
  const emails = ["member@example.com", "caretaker@example.com", "viewer@example.com"];
  const users = await db
    .select({ id: userSchema.id, email: userSchema.email })
    .from(userSchema)
    .where(inArray(userSchema.email, emails));
  const idOf = (email: string | null) => (email ? (users.find((u) => u.email === email)?.id ?? null) : null);
  if (users.length < emails.length) return;

  const rows = seedRows(now);
  await db
    .insert(todoSchema)
    .values(
      rows.map(({ assignee, author, doneBy, linkedEventId: _linkedEventId, ...row }) => ({
        ...row,
        assigneeId: idOf(assignee),
        doneBy: idOf(doneBy),
        createdBy: idOf(author)!,
        updatedBy: idOf(author)!,
      })),
    )
    .onConflictDoNothing({ target: todoSchema.id });

  // Each seeded todo's event is also a link row, as the migration's
  // backfill makes for stored todos: the device reads links from rows.
  const links = rows
    .filter((row) => row.linkedEventId)
    .map((row) => ({
      id: entryTodoId(row.linkedEventId!, row.id),
      groupId: row.groupId,
      entryId: row.linkedEventId!,
      todoId: row.id,
      createdBy: idOf(row.author)!,
      updatedBy: idOf(row.author)!,
    }));
  if (links.length)
    await db
      .insert(timelineEntryTodoSchema)
      .values(links)
      .onConflictDoNothing({ target: timelineEntryTodoSchema.id });
};
