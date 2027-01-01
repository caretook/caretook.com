// What both stores' pictures share (app-store-screenshots.mjs, the iPhone's;
// play-store-screenshots.mjs, Android's): the screens, the sample group's day as
// a picture shows it, the page's part, and the server the page talks to.
//
// The day (`stage`): the group has a family's name, nothing is overdue, the
// timeline says who added each entry, and its newest note, which has a photo, is
// another member's. In Spanish the words these screens show are Spanish too.
// Rows are changed in SQL, and each change says how to undo it (`putBack`).
// The group must be seeded today: its days count from the seed's.
import { createServer } from "node:http";

import {
  NOTE_FRAGMENT,
  NOTE_PHOTO_NODE,
  encodeNoteDoc,
  noteDocFromText,
} from "../../packages/data/src/domain/live-notes/noteYjs.ts";
import { chromium } from "@playwright/test";

import { DEV_FAMILY, PASSWORD, psql } from "./fixtures.mjs";
import { fail, passOnTo, signInPage } from "./iphone-app.mjs";
import { tapSource } from "./tap-list.mjs";

/** The page says nothing for this long: it's stuck. A new simulator on a busy Mac takes two minutes to its first word. */
const SILENCE_MS = 300_000;
/** Days enough that no screen here shows a todo moved so far. */
const AWAY_DAYS = 120;
const LIVE = `group_id = '${DEV_FAMILY}' AND deleted_at IS NULL`;
/** The note with the photo, added for the run and deleted after it. */
const PHOTO_NOTE = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bfa0001";

/** The family's own time zone, which the phone is set to: elsewhere every time shows twice. */
export const familyTimeZone = () =>
  psql(`SELECT time_zone FROM care_recipient WHERE group_id = '${DEV_FAMILY}' LIMIT 1`);

// `SHOTS_CLOCK=18:27`: the clock of the set a picture is taken again for. The day on the screen stays the real one.
const clock = process.env.SHOTS_CLOCK || undefined;
if (clock && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))
  fail("SHOTS_CLOCK: a time of day as HH:MM, 24-hour (18:27)");
const startedAt = new Date();
const HOUR_MINUTE = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
/** How many minutes on `SHOTS_CLOCK` is from `now` ("HH:MM") the same day: 0 without one, less than 0 for earlier. */
export const clockShift = (now) => {
  const minutes = (text) => text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  return clock ? minutes(clock) - minutes(now) : 0;
};
/** The same in the family's own time, from when the run began. */
const familyShift = (timeZone) =>
  clockShift(startedAt.toLocaleTimeString("en-US", { timeZone, ...HOUR_MINUTE }));
/** The picture's now, as SQL: the database's own, by the clock asked for. */
const nowSql = (timeZone) => `(now() + interval '${familyShift(timeZone)} minutes')`;
/** The family's own time as the run began, for the clock at the top of the picture: 24-hour when asked. */
export const familyTime = (timeZone, options = { hour: "numeric", minute: "2-digit" }) =>
  (clock ? new Date(`2000-01-01T${clock}:00Z`) : startedAt)
    .toLocaleTimeString("en-US", { timeZone: clock ? "UTC" : timeZone, ...options })
    .replace(/\s.*/, "");

/**
 * With `SHOTS_CLOCK`, the page's own clock at that time today, for a phone whose
 * clock can't be set (a simulator's is the Mac's): what is now, next and due fits it. Put before the app's code.
 */
export function pageClock(timeZone) {
  if (!clock) return "";
  return `{
    const Real = Date;
    const by = ${60_000 * familyShift(timeZone)};
    window.Date = new Proxy(Real, {
      construct: (_, given, as) => Reflect.construct(Real, given.length ? given : [Real.now() + by], as),
      apply: () => String(new Real(Real.now() + by)),
      get: (_, key) => (key === "now" ? () => Real.now() + by : Reflect.get(Real, key)),
    });
  }\n`;
}

/**
 * The pictures, named in the store's order (the bottom bar's) and taken in this
 * one. `path`: the group's page. `ready`: what shows once its data is there.
 * `jot`: the line typed into Jot, opened there. `papers`: what is put into Jot
 * before it (`PAPERS`), the last on top. `short`: what is otherwise on a short
 * screen (Google's 9:16), by language. `everyone`: each event and todo near
 * now has its people first (`giveEveryone`), for the rest of the run. Jot comes last: its papers leave a count on
 * its button.
 * `settle`: scrolled, at most so far (and at least `from`), to where the header
 * and the tab bar cut the fewest words.
 * The care booklet isn't one (ops/app-store.md).
 */
const SCREENS = [
  {
    name: "1-timeline",
    path: "/timeline",
    ready: "main ol > li",
    settle: 300,
    // A short screen starts at the day's own cards, past the search.
    short: { en: { from: 160, settle: 170 }, es: { from: 160, settle: 170 } },
  },
  { name: "4-medications", path: "/medications/schedule", ready: "main li", settle: 300 },
  { name: "5-contacts", path: "/contacts", ready: "main li", settle: 300 },
  { name: "2-planner", path: "/planner", ready: "main li", everyone: true, settle: 300 },
  {
    name: "3-jot",
    path: "/timeline",
    ready: "main ol > li",
    papers: ["contacts", "therapy", "label", "list", "labs"],
    jot: {
      en: "Walked to the mailbox with the walker; bp 128/76",
      es: "Caminó hasta el buzón con el andador. Presión 128/76.",
    },
    // English Jot makes cards of the line: on a short screen they leave room for three papers under a shorter one.
    short: { en: { jot: "Walked to the mailbox; bp 128/76", papers: ["label", "list", "labs"] } },
  },
];

/**
 * Made-up papers, drawn as PDFs, which the app reads itself: no row in Jot is
 * written here. `readAs`: a picked file is a paper to keep until the person says
 * it is a list or a label ("Read it another way", by its place in that menu).
 */
const PAPERS = {
  labs: {
    title: "Laboratory report",
    lines: ["Patient: Edith Ashgrove", "Collected: {day}"],
    table: [
      ["Test", "Result", "Units", "Reference Range"],
      ["Glucose", "104", "mg/dL", "70 - 99"],
      ["Hemoglobin A1c", "6.4", "%", "4.0 - 5.6"],
      ["Creatinine", "0.9", "mg/dL", "0.6 - 1.1"],
      ["Potassium", "4.2", "mmol/L", "3.5 - 5.1"],
      ["Sodium", "139", "mmol/L", "136 - 145"],
    ],
  },
  list: {
    title: "Medication list",
    lines: [
      "Metformin 500 mg twice a day",
      "Calcium with vitamin D 600 mg every evening",
      "Aspirin 81 mg every morning",
    ],
    readAs: 1,
  },
  label: {
    title: "Cornerstone Pharmacy",
    lines: [
      "EDITH ASHGROVE",
      "OMEPRAZOLE 20 MG CAPSULES",
      "Take 1 capsule by mouth every morning",
      "QTY: 30",
    ],
    readAs: 2,
  },
  contacts: {
    title: "Care team",
    lines: [
      "Dr. Nora Whitfield, Podiatry, (555) 555-0142",
      "Oak Street Dental, (555) 555-0163",
      "Carla Nguyen, Home health aide, (555) 555-0101",
    ],
    readAs: 3,
  },
  therapy: {
    title: "Physical therapy",
    lines: [
      "Date: {day}",
      "Balance is better.",
      "Walk 10 minutes twice a day.",
      "Heel raises, 10 in the morning.",
    ],
  },
};

/** The papers as files for the page: `{ name, data (base64), readAs }`. Dated two days ago. */
async function drawPapers(names) {
  const day = new Date(Date.now() - 2 * 86_400_000).toLocaleDateString("en-US");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const drawn = [];
    for (const name of names) {
      const { title, lines, table = [], readAs } = PAPERS[name];
      const rows = table.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("");
      await page.setContent(
        `<style>body{font:18px Arial}td{padding:8px 40px 8px 0}</style><h2>${title}</h2>${lines
          .map((line) => `<p>${line.replace("{day}", day)}</p>`)
          .join("")}<table>${rows}</table>`,
      );
      const data = (await page.pdf({ format: "Letter" })).toString("base64");
      drawn.push({ name: `${title}.pdf`, data, readAs });
    }
    return drawn;
  } finally {
    await browser.close();
  }
}

/** The staged entries' words. */
const WORDS = {
  en: {
    family: "Edie's Family",
    title: "Timeline",
    photo: ["The last of the roses", "Now on the kitchen table."],
    dinner: "June is making the lemon chicken. Home by 7:30.",
    plan: "Exercises after breakfast, then a rest.",
  },
  es: {
    family: "La familia de Edie",
    title: "Cronología",
    photo: ["Las últimas rosas", "Ya están en la mesa de la cocina."],
    dinner: "June va a preparar pollo al limón.",
    plan: "Ejercicios después del desayuno y luego un buen descanso.",
  },
};

/** The seeded words the five screens show, in Spanish, by where they are kept. */
const SPANISH = {
  "timeline_entry.title": {
    "Dinner at Aunt June's": "Cena en casa de la tía June",
    "Plan for today": "Plan para hoy",
    "Orange juice": "Jugo de naranja",
    "Scrambled eggs and toast": "Huevos revueltos y pan tostado",
    "Library trip": "Visita a la biblioteca",
    "Walking group": "Grupo de caminata",
    "Physical therapy": "Fisioterapia",
    "Cardiology follow-up: Dr. Patel": "Control de cardiología: Dr. Patel",
  },
  "timeline_entry.body": {
    "First steps of the day. Eased once she got moving.":
      "Los primeros pasos del día. Mejoró al empezar a moverse.",
    "Standing, after 1 minute. Said she felt fine.": "De pie, después de 1 minuto. Dijo que se sentía bien.",
    "Sitting.": "Sentada.",
  },
  "note_document.text": {
    "She has two large-print mysteries to return. The side door has no steps.":
      "Tiene que devolver dos novelas en letra grande. La puerta lateral no tiene escalones.",
    "Porch steps this time. Wear the walking shoes and bring the exercise sheet.":
      "Esta vez, los escalones de la entrada. Llevar los zapatos para caminar y la hoja de ejercicios.",
  },
  "timeline_entry.details.note": {
    "Stiff knee, before her exercises.": "Rodilla rígida, antes de los ejercicios.",
  },
  "timeline_entry.details.name": { "Stiff knee": "Rodilla rígida" },
  "timeline_entry.details.amount": {
    "1 tablet": "1 tableta",
    "2 tablets": "2 tabletas",
    "1 drop in each eye": "1 gota en cada ojo",
  },
  "care_recipient.preferred_name": { "Grandma Edie": "Abuela Edie" },
  "medication.name": { "Calcium with vitamin D": "Calcio con vitamina D" },
  "medication.dose": {
    "1 tablet": "1 tableta",
    "2 tablets": "2 tabletas",
    "1 drop in each eye": "1 gota en cada ojo",
  },
  "medication_pass.name": { Morning: "Mañana", Evening: "Noche" },
  "timeline_entry_member.name": { "Aunt June": "Tía June" },
  "tag.name": { Errands: "Mandados", "Blood pressure": "Presión arterial" },
  "care_group_member.relationship": { "Aide from Sunrise Home Care": "Ayudante de Sunrise Home Care" },
  "provider.specialty": {
    "Home health aide": "Ayudante de salud en casa",
    "Internal medicine": "Medicina interna",
    Cardiology: "Cardiología",
  },
  "todo.title": {
    "Pick up groceries": "Comprar los víveres",
    "Buy nightlight bulbs for the bathroom": "Comprar focos para la luz del baño",
    "Call June about Saturday afternoons": "Preguntarle a June por los sábados",
    "Call the pharmacy about the refill": "Llamar a la farmacia por el resurtido",
    "Take the trash out": "Sacar la basura",
    "Ask Dr. Patel's office about the stress test":
      "Preguntar al consultorio del Dr. Patel por la prueba de esfuerzo",
    "Sit with Edie while Maria is out": "Acompañar a Edie mientras Maria no está",
    "Return the large-print mysteries": "Devolver las novelas en letra grande",
    "Put the papers together": "Reunir los papeles",
    "Copy out this week's blood pressure readings": "Copiar la presión arterial de esta semana",
    "Find the referral letter": "Buscar la carta de referencia",
    "Find someone to drive": "Encontrar quién maneje",
    "Get ready for Dr. Patel's visit": "Preparar la cita con el Dr. Patel",
  },
};

const quoted = (text) => `'${String(text).replaceAll("'", "''")}'`;

/** A note's stored document: its text, then the photo `id` on a line of its own. */
function noteWithPhoto(text, id) {
  const doc = noteDocFromText(text);
  const body = doc.getXmlFragment(NOTE_FRAGMENT);
  // The paragraph's own class: yjs is the data package's, not this folder's.
  const photo = new (body.get(0).constructor)(NOTE_PHOTO_NODE);
  photo.setAttribute("id", id);
  body.push([photo]);
  return encodeNoteDoc(doc);
}

/** Changes `table`'s rows that fit `where`: `sets` is a column's new value, as SQL. Undone row by row. */
function patch(putBack, table, where, sets) {
  const columns = Object.keys(sets).map((column) => `"${column}"`);
  const before = psql(`SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]') FROM "${table}" t WHERE ${where}`);
  const ids = JSON.parse(before).map(({ id }) => quoted(id));
  if (!ids.length) return 0;
  const these = `t.id IN (${ids.join(",")})`;
  putBack.push(() =>
    psql(
      `UPDATE "${table}" t SET (${columns}) = (SELECT ${columns} FROM jsonb_populate_recordset(NULL::"${table}", ${quoted(before)}) r WHERE r.id = t.id) WHERE ${these}`,
    ),
  );
  psql(
    `UPDATE "${table}" t SET ${Object.entries(sets)
      .map(([column, value]) => `"${column}" = ${value}`)
      .join(", ")} WHERE ${these}`,
  );
  return ids.length;
}

/** The seeded words in Spanish; fails on one the seed no longer has, so a picture never mixes the two. */
function inSpanish(putBack) {
  for (const [place, words] of Object.entries(SPANISH)) {
    const [table, column, key] = place.split(".");
    for (const [english, spanish] of Object.entries(words)) {
      const now = key ? `"${column}" ->> '${key}'` : `"${column}"`;
      const next = key
        ? `jsonb_set("${column}", '{${key}}', to_jsonb(${quoted(spanish)}::text))`
        : quoted(spanish);
      const where = `t.group_id = '${DEV_FAMILY}' AND ${now} = ${quoted(english)}`;
      // A note's formatted copy would still say it in English.
      const copy = table === "note_document" ? { snapshot: "NULL" } : {};
      if (!patch(putBack, table, where, { [column]: next, ...copy }))
        throw new Error(`the sample group has no ${place} "${english}"`);
    }
  }
}

/** The day as a store's picture shows it. `putBack` takes how to undo each change made. */
export function stage(putBack, { language = "en", timeZone, short = false }) {
  const words = WORDS[language];
  const now = nowSql(timeZone);
  const local = `(${now} AT TIME ZONE '${timeZone}')`;
  patch(putBack, "care_group", `id = '${DEV_FAMILY}'`, { name: quoted(words.family) });
  patch(
    putBack,
    "todo",
    `${LIVE} AND done_at IS NULL AND due_on <= ${local}::date AND (due_on < ${local}::date OR due_time IS NOT NULL)`,
    { due_on: `due_on + ${AWAY_DAYS}` },
  );
  // One line each, so the first screen shows more of them.
  const entry = (title) =>
    `entry_id IN (SELECT id FROM timeline_entry WHERE ${LIVE} AND title = ${quoted(title)})`;
  for (const [title, text] of [
    ["Dinner at Aunt June's", words.dinner],
    ["Plan for today", words.plan],
  ])
    if (!patch(putBack, "note_document", entry(title), { text: quoted(text), snapshot: "NULL" }))
      throw new Error(`the sample group has no entry "${title}"`);
  // The timeline shows one note, the one with the photo: the other goes to a day not shown.
  patch(putBack, "timeline_entry", `${LIVE} AND title = 'Plan for today'`, {
    occurred_at: `occurred_at - interval '${AWAY_DAYS} days'`,
  });
  // The full look, as only it says that a note has a photo.
  patch(putBack, "user", "email = 'member@example.com'", {
    preferences: `preferences || '{"authorAvatars": "show", "timelineView": "cards"}'`,
  });
  putBack.push(() => psql(`DELETE FROM timeline_entry WHERE id = '${PHOTO_NOTE}'`));
  const [title, text] = words.photo.map(quoted);
  const by = "(SELECT id FROM \"user\" WHERE email = 'caretaker@example.com')";
  const group = `'${DEV_FAMILY}'`;
  const recipient = `(SELECT id FROM care_recipient WHERE group_id = ${group} LIMIT 1)`;
  // A little before now, and before the family leaves for dinner.
  const at = `date_trunc('hour', least(${now}, (${local}::date + time '17:30') AT TIME ZONE '${timeZone}') - interval '30 minutes') + interval '10 minutes'`;
  // The row says it has a photo; nothing here opens it, so the file has no bytes.
  psql(`BEGIN;
    DELETE FROM timeline_entry WHERE id = '${PHOTO_NOTE}';
    INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, time_zone, title, created_by, updated_by)
      VALUES ('${PHOTO_NOTE}', ${group}, ${recipient}, 'note', ${at}, '${timeZone}', ${title}, ${by}, ${by});
    INSERT INTO note_document (id, group_id, entry_id, text, snapshot, created_by, updated_by)
      VALUES ('${PHOTO_NOTE}', ${group}, '${PHOTO_NOTE}', ${text}, '${noteWithPhoto(words.photo[1], PHOTO_NOTE)}', ${by}, ${by});
    INSERT INTO recipient_document (id, group_id, recipient_id, kind, entry_id, name, mime, file_bytes, file_key, wrapped_key, state, created_by, updated_by)
      VALUES ('${PHOTO_NOTE}', ${group}, ${recipient}, 'entry', '${PHOTO_NOTE}', 'Roses', 'image/jpeg', 1, 'store-picture', 'store-picture', 'ready', ${by}, ${by});
    COMMIT;`);
  // On a short screen the pharmacy's tag pushes a contact's words behind Jot: it goes to a past contact, not shown.
  const contact = (name) => `(SELECT id FROM provider WHERE ${LIVE} AND name = ${quoted(name)})`;
  const todo = (name) => `(SELECT id FROM todo WHERE ${LIVE} AND title = ${quoted(name)} LIMIT 1)`;
  if (short) {
    patch(putBack, "record_tag", `provider_id = ${contact("Cornerstone Pharmacy")}`, {
      provider_id: contact("Dr. Alan Whitford"),
    });
    // The groceries' own goes the same way, to a todo the planner won't show.
    patch(putBack, "record_tag", `todo_id = ${todo("Pick up groceries")}`, {
      todo_id: todo("Return the large-print mysteries"),
    });
  }
  if (language === "es") inSpanish(putBack);
}

/** Who goes along, where the seed has nobody yet. */
const GOING = [
  ["Walking group", "caretaker@example.com"],
  ["Library trip", "easyhelper@example.com"],
];
/** The start of their rows' ids, one for each visit. */
const GOING_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9f";

/** The planner's todos near now, each with who does it: the seed's own name for them, when, and who. */
const EVERYONE = {
  "Pick up groceries": [0, "viewer@example.com"],
  "Take the trash out": [0],
  // A short screen has no room for a third today.
  "Call June about Saturday afternoons": [0, "member@example.com", 1],
  "Call the pharmacy about the refill": [1, "caretaker@example.com"],
};

/** Nothing near now waits for a taker: the events get their people, and the todos of the next weeks but `EVERYONE` go. */
function giveEveryone(putBack, { short }) {
  const timeZone = familyTimeZone();
  const now = nowSql(timeZone);
  const today = `(${now} AT TIME ZONE '${timeZone}')::date`;
  const user = (email) => `(SELECT id FROM "user" WHERE email = ${quoted(email)})`;
  const spanish = SPANISH["todo.title"];
  const called = (title) => `t.title IN (${quoted(title)}, ${quoted(spanish[title] ?? title)})`;
  const mine = Object.keys(EVERYONE);
  patch(
    putBack,
    "todo",
    `${LIVE} AND done_at IS NULL AND due_on < ${today} + 30 AND NOT (${mine.map(called).join(" OR ")})`,
    { due_on: `due_on + ${AWAY_DAYS}` },
  );
  for (const [title, [days, email, later = days]] of Object.entries(EVERYONE))
    if (
      !patch(putBack, "todo", `${LIVE} AND done_at IS NULL AND ${called(title)}`, {
        due_on: `${today} + ${short ? later : days}`,
        ...(email && { assignee_id: user(email) }),
      })
    )
      throw new Error(`the sample group has no todo "${title}"`);
  // Every visit near now: of one that comes again in two days, the last is over and the next is on the screen too.
  const near = `occurred_at BETWEEN ${now} - interval '1 day' AND ${now} + interval '2 days'`;
  const soon = (title, when = near) => {
    const ids = psql(
      `SELECT id FROM timeline_entry WHERE ${LIVE} AND title IN (${quoted(title)}, ${quoted(SPANISH["timeline_entry.title"][title])}) AND ${when} ORDER BY occurred_at`,
    );
    if (!ids) throw new Error(`the sample group has no upcoming "${title}": seed it again`);
    return ids.split("\n").map(quoted);
  };
  // The picture's own day's: yesterday's is a group seeded then.
  const tonight = `(occurred_at AT TIME ZONE '${timeZone}')::date = ${today}`;
  const dinner = `entry_id IN (${soon("Dinner at Aunt June's", tonight)})`;
  // A line less, so a short screen shows two todos whole.
  if (short)
    patch(putBack, "note_document", `${dinner} AND text = ${quoted(WORDS.en.dinner)}`, {
      text: quoted("June is making the lemon chicken."),
      snapshot: "NULL",
    });
  const maya = user("member@example.com");
  patch(putBack, "timeline_entry_member", `${dinner} AND user_id = ${maya}`, { role: "'driver'" });
  const visits = GOING.flatMap(([title, email]) => soon(title).map((entry) => [entry, email]));
  const gone = () => psql(`DELETE FROM timeline_entry_member WHERE id::text LIKE '${GOING_ID}%'`);
  gone();
  putBack.push(gone);
  for (const [at, [entry, email]] of visits.entries())
    psql(`INSERT INTO timeline_entry_member (id, group_id, entry_id, role, user_id, created_by, updated_by)
      VALUES ('${GOING_ID}${String(at + 1).padStart(4, "0")}', '${DEV_FAMILY}', ${entry}, 'going', ${user(email)}, ${maya}, ${maya})`);
}

/** Undoes what `stage` did, newest first, each on its own: one that fails leaves the others to go on. */
export function undoAll(putBack) {
  for (const undo of putBack.reverse()) {
    try {
      undo();
    } catch (error) {
      // Said at once: where the run itself threw, nothing after this is.
      console.error(`The sample group wasn't put back whole: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

/** Runs in the page: signs in, then shows each screen and waits for its picture. */
function pageDriver(signIn, { control, group, password, screens, title, cards, homeLine }) {
  const tell = (path, body) =>
    fetch(`${control}${path}`, { method: "POST", body: JSON.stringify(body) }).then((answer) =>
      answer.json(),
    );
  const { page } = window.__tap;
  /**
   * How badly the screen cuts what it shows. Words at the tab bar's top edge or behind Jot's circle, and words, icons
   * and controls under the header (or a day's heading stuck below it). What is
   * below the bar counts as much where the phone's home line (Android's) strikes it through, and little elsewhere.
   */
  const cut = (stuck) => {
    const main = document.querySelector("main");
    const bar = page.one("[data-tab-bar]").getBoundingClientRect();
    const jot = page.one("[data-tab-bar-jot]").getBoundingClientRect();
    let head = page.one("header").getBoundingClientRect().bottom;
    for (const r of stuck.map((el) => el.getBoundingClientRect()))
      if (r.height && r.top <= head + 1) head = Math.max(head, r.bottom);
    const crosses = (r, top, bottom) => r.width > 1 && r.top < bottom && r.bottom > top;
    const lines = [];
    const words = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      // Not what a closed line holds.
      if (!words.currentNode.parentElement.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(words.currentNode);
      // The letters themselves: a line's box has room above and below them.
      for (const { left, right, width, top, height } of range.getClientRects())
        lines.push({ left, right, width, top: top + height * 0.2, bottom: top + height * 0.85 });
    }
    const controls = page
      .all("svg, button, input, a", main)
      // Of a bare icon's button only the icon shows.
      .filter((el) => el.checkVisibility())
      .filter((el) => el.matches("svg, input") || el.textContent.trim())
      .map((el) => el.getBoundingClientRect())
      // Not the link that lies over a whole card.
      .filter(({ height }) => height < 60);
    const atBar = lines.filter(
      (r) =>
        crosses(r, bar.top - 1, bar.top + 1) ||
        (crosses(r, jot.top, bar.top) && r.left < jot.right && r.right > jot.left) ||
        // Beside the bar's round ends, where a letter or two would show.
        (crosses(r, bar.top, bar.bottom) && (r.left < bar.left + 16 || r.right > bar.right - 16)),
    );
    const atHead = [...lines, ...controls].filter((r) => crosses(r, head - 1, head + 4));
    // The page's title has its room under the header, or is gone.
    const title = page.one("h1", main)?.getBoundingClientRect();
    if (title && scrollY > 0 && crosses(title, head - 1, head + 12)) atHead.push(title);
    // Below the bar nothing is whole, and Android draws its home line there, which strikes words through.
    const below = [...lines, ...controls].filter((r) => crosses(r, bar.bottom, innerHeight));
    return 10 * (atBar.length + atHead.length) + below.length * (homeLine ? 10 : 1);
  };
  /** Scrolls down to where least is cut, and no further than that is worth: the page's title is above. */
  const settle = (most, least = 0) => {
    const stuck = page.all("main *").filter((el) => getComputedStyle(el).position === "sticky");
    let best = { at: least, cost: Infinity };
    for (let at = least; at <= most; at++) {
      scrollTo({ top: at, behavior: "instant" });
      const cost = cut(stuck) + at / 50;
      if (cost < best.cost) best = { at, cost };
    }
    scrollTo({ top: best.at, behavior: "instant" });
  };
  // A simulator has no camera, and Jot then shows a file button where every real phone that scans shows Scan.
  const bridge = window.Capacitor;
  const native = bridge.nativePromise.bind(bridge);
  bridge.nativePromise = (plugin, method, options) => {
    const answer = native(plugin, method, options);
    return plugin === "TextCapture" && method === "available"
      ? answer.then((phone) => ({ ...phone, camera: true }))
      : answer;
  };
  /** Puts a file into Jot as a drop does, waits until it is read, and has it read another way if asked. */
  const give = async ({ name, data, readAs }) => {
    const rows = () => page.all("[data-sheet=panel] [data-quick-line]");
    const before = rows().length;
    const dropped = new DataTransfer();
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    dropped.items.add(new File([bytes], name, { type: "application/pdf" }));
    page
      .one("[data-quick-entry]")
      .dispatchEvent(new DragEvent("drop", { dataTransfer: dropped, bubbles: true, cancelable: true }));
    // Android's first file waits for a yes to Google's reader.
    await page.until(
      () => {
        page.one('[data-scan-way="start"]')?.click();
        return rows().length > before && !/Reading|Leyendo/.test(rows()[0].textContent);
      },
      `${name} to be read`,
      60_000,
    );
    if (rows()[0].dataset.quickLine === "refused") throw new Error(`Jot refused ${name}`);
    await page.quiet(2500);
    if (readAs === undefined) return;
    page.all("button", rows()[0]).find(page.shown).click();
    (await page.until(() => page.one("[data-scan-read-as] button"), `${name}'s check`)).click();
    (await page.until(() => page.all("[role=menuitemradio]")[readAs], "the ways to read it")).click();
    await page.until(() => !page.one("[role=menuitemradio]"), "the menu to close");
    await page.quiet(2000);
    (await page.until(() => page.named(/^(Cancel|Cancelar)$/), "Cancel")).click();
    await page.until(() => page.one("[data-sheet=panel] [data-quick-line]"), "Jot again");
    await page.quiet(1000);
  };
  const start = async () => {
    // The script's own presses leave a focus ring, which a finger's don't.
    const bare = document.head.appendChild(document.createElement("style"));
    bare.textContent =
      ":focus-visible,[data-focus-visible]{outline:none!important;box-shadow:none!important}";
    await signIn(page, { group, password, title });
    page.group = group;
    for (const { name, path, ready, jot, papers = [], everyone, settle: settles, from } of screens) {
      if (everyone) await tell("/everyone", {});
      await page.go(path, () => page.one(ready));
      await document.fonts.ready;
      scrollTo(0, 0);
      if (everyone)
        await page.until(
          () =>
            page.all("main [data-todo-tick]").filter(page.shown).length >= 4 &&
            !page
              .all("main button")
              .some(
                (b) =>
                  page.shown(b) &&
                  b.getBoundingClientRect().top < innerHeight + 300 &&
                  /I.ll take it|encargo/.test(b.textContent),
              ),
          "everyone to have a name",
          30_000,
        );
      if (settles) {
        await page.quiet();
        settle(settles, from);
      }
      if (jot) {
        page.one("[data-tab-bar-jot]").click();
        const line = await page.until(() => page.one("[data-sheet=panel] textarea"), "Jot");
        await page.quiet();
        for (const paper of papers) await give(paper);
        page.type(page.one("[data-sheet=panel] textarea") ?? line, jot);
        if (cards)
          await page.until(() => page.one("[data-sheet=panel] [data-quick-card]"), "what Jot made of it");
      }
      document.activeElement?.blur();
      await page.quiet(2000);
      // Jot gives the focus back to its buttons late.
      document.activeElement?.blur();
      await page.quiet(300);
      await tell("/shoot", { name });
    }
    await tell("/done", {});
  };
  start().catch((error) => tell("/failed", { error: `${error?.message ?? error}` }).catch(() => {}));
}

/** The page's script, for the app that reaches this Mac at `host`. */
export const pictureScript = async ({
  host,
  controlPort,
  screens: asked,
  language = "en",
  short = false,
}) => {
  const screens = asked.map((screen) => {
    const jot = screen.jot?.[language];
    return { ...screen, jot, ...(short && screen.short?.[language]) };
  });
  const drawn = [];
  for (const screen of screens) drawn.push(screen.papers && (await drawPapers(screen.papers)));
  return `${tapSource()}\n(${pageDriver})(${signInPage}, ${JSON.stringify({
    control: `http://${host}:${controlPort}/shots`,
    group: `/app/groups/${DEV_FAMILY}`,
    password: PASSWORD,
    title: WORDS[language].title,
    // Jot reads a line into cards in English alone.
    cards: language === "en",
    homeLine: short,
    screens: screens.map((screen, at) => ({ ...screen, papers: drawn[at] })),
  })});`;
};

/** The screens whose name fits `SHOTS_ONLY` (every one, without it). */
export function pickedScreens(only = process.env.SHOTS_ONLY ?? "") {
  const picked = SCREENS.filter(({ name }) => new RegExp(only).test(name));
  if (!picked.length) fail("SHOTS_ONLY names no picture");
  return picked;
}

/**
 * The server the app talks to, on `controlPort`: it takes a picture (`shoot`, by
 * name) when the page says it is still, and passes the rest on to the worktree's
 * at `port`. `putBack` is `stage`'s. `finished` is what went wrong, or undefined; a run stopped by hand
 * ends as one that failed does, so the rows go back.
 */
export async function pictureServer({ port, controlPort, shoot, putBack, short = false }) {
  let end;
  const finished = new Promise((resolve) => (end = resolve));
  let silence;
  const heard = () => {
    clearTimeout(silence);
    silence = setTimeout(() => end("the page went silent"), SILENCE_MS);
  };
  const passOn = passOnTo(port);
  const server = createServer(async (request, response) => {
    if (!request.url.startsWith("/shots/")) return passOn(request, response);
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("content-type", "application/json");
    let body = "";
    for await (const chunk of request) body += chunk;
    heard();
    const said = body ? JSON.parse(body) : {};
    if (request.url === "/shots/shoot") {
      try {
        await shoot(said.name);
      } catch (error) {
        end(`${said.name}: ${error.message}`);
      }
    }
    if (request.url === "/shots/everyone") {
      try {
        giveEveryone(putBack, { short });
      } catch (error) {
        // Ends the run by its own way out, which puts the rows back.
        end(`the planner's people: ${error.message}`);
      }
    }
    response.end("{}");
    if (request.url === "/shots/failed") end(said.error);
    if (request.url === "/shots/done") end();
  });
  server.keepAliveTimeout = 0;
  // Before any row changes: a port in use ends the run here, with the group as it was.
  await new Promise((resolve, reject) => {
    server.once("error", reject).listen(controlPort, "127.0.0.1", resolve);
  }).catch((error) => fail(`port ${controlPort} (SHOTS_CONTROL_PORT): ${error.message}`));
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => end(`stopped (${signal})`));
  return {
    finished,
    heard,
    close() {
      clearTimeout(silence);
      server.closeAllConnections();
      server.close();
    },
  };
}
