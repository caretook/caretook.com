// What both stores' pictures share (app-store-screenshots.mjs, the iPhone's;
// play-store-screenshots.mjs, Android's): the screens, the sample group's day as
// a picture shows it, the page's part, and the server the page talks to.
//
// The day (`stage`): the group has a family's name, nothing is overdue, the
// timeline says who added each entry, and its newest note, which has a photo, is
// another member's. In Spanish the words these screens show are Spanish too.
// Rows are changed in SQL, and each change says how to undo it (`putBack`).
import { createServer } from "node:http";

import {
  NOTE_FRAGMENT,
  NOTE_PHOTO_NODE,
  encodeNoteDoc,
  noteDocFromText,
} from "../../packages/data/src/domain/live-notes/noteYjs.ts";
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

/** The family's own time now, for the clock at the top of the picture: 24-hour when asked. */
export const familyTime = (timeZone, options = { hour: "numeric", minute: "2-digit" }) =>
  new Date().toLocaleTimeString("en-US", { timeZone, ...options }).replace(/\s.*/, "");

/**
 * The pictures, named in the store's order and taken in this one. `path`: the
 * group's page. `ready`: what shows once its data is there. `jot`: the line typed
 * into Jot, opened there. `noTodos`: the todos near now are put out of sight
 * first (`hideTodos`), for the rest of the run: so it comes last. `settle`:
 * scrolled to where the header and the tab bar cut the fewest words.
 * The care booklet isn't one (ops/app-store.md).
 */
const SCREENS = [
  { name: "1-timeline", path: "/timeline", ready: "main ol > li", settle: true },
  { name: "2-medications", path: "/medications/schedule", ready: "main li" },
  { name: "4-todos", path: "/todos", ready: "main li" },
  {
    name: "5-jot",
    path: "/timeline",
    ready: "main ol > li",
    jot: {
      en: "Walked to the mailbox with the walker; bp 128/76",
      es: "Caminó hasta el buzón con el andador. Presión 128/76.",
    },
  },
  // Its events alone: the todos have a picture of their own.
  { name: "3-planner", path: "/planner", ready: "main li", noTodos: true, settle: true },
];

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
  "tag.name": { Errands: "Mandados" },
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
export function stage(putBack, { language = "en", timeZone }) {
  const words = WORDS[language];
  const local = `(now() AT TIME ZONE '${timeZone}')`;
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
  const at = `date_trunc('hour', least(now(), (${local}::date + time '17:30') AT TIME ZONE '${timeZone}') - interval '30 minutes') + interval '10 minutes'`;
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
  if (language === "es") inSpanish(putBack);
}

/** Puts the open todos of the next weeks out of sight. */
const hideTodos = (putBack) =>
  patch(putBack, "todo", `${LIVE} AND done_at IS NULL AND due_on < current_date + 30`, {
    due_on: `due_on + ${AWAY_DAYS}`,
  });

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
function pageDriver(signIn, { control, group, password, screens, title, cards }) {
  const tell = (path, body) =>
    fetch(`${control}${path}`, { method: "POST", body: JSON.stringify(body) }).then((answer) =>
      answer.json(),
    );
  const { page } = window.__tap;
  /**
   * How badly the screen cuts what it shows. Most of all: words at the tab bar's top edge or behind Jot's circle, and
   * words, icons and controls under the header or a day's heading stuck below it. A little: words below the bar.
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
      const range = document.createRange();
      range.selectNodeContents(words.currentNode);
      lines.push(...range.getClientRects());
    }
    const controls = page.all("svg, button, input, a", main).map((el) => el.getBoundingClientRect());
    const atBar = lines.filter(
      (r) =>
        crosses(r, bar.top - 1, bar.top + 1) ||
        (crosses(r, jot.top, bar.top) && r.left < jot.right && r.right > jot.left),
    );
    const atHead = [...lines, ...controls].filter((r) => crosses(r, head - 1, head + 4));
    // Android draws its home line over the page, which strikes through words behind it.
    const middle = innerWidth / 2;
    const struck = lines.filter(
      (r) => crosses(r, innerHeight - 15, innerHeight - 9) && r.left < middle + 56 && r.right > middle - 56,
    );
    const below = lines.filter((r) => crosses(r, bar.bottom, innerHeight));
    return 10 * (atBar.length + atHead.length + struck.length) + below.length;
  };
  /** Scrolls down to where least is cut, and no further than that is worth: the page's title is above. */
  const settle = () => {
    const stuck = page.all("main *").filter((el) => getComputedStyle(el).position === "sticky");
    let best = { at: 0, cost: Infinity };
    for (let at = 0; at <= 300; at += 2) {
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
  const start = async () => {
    await signIn(page, { group, password, title });
    page.group = group;
    for (const { name, path, ready, jot, noTodos, settle: settles } of screens) {
      if (noTodos) await tell("/hide-todos", {});
      await page.go(path, () => page.one(ready));
      await document.fonts.ready;
      scrollTo(0, 0);
      if (noTodos) await page.until(() => !page.one("main [data-todo-tick]"), "the todos to go");
      if (settles) {
        await page.quiet();
        settle();
      }
      if (jot) {
        page.one("[data-tab-bar-jot]").click();
        const line = await page.until(() => page.one("[data-sheet=panel] textarea"), "Jot");
        await page.quiet();
        page.type(line, jot);
        if (cards)
          await page.until(() => page.one("[data-sheet=panel] [data-quick-card]"), "what Jot made of it");
      }
      document.activeElement?.blur();
      await page.quiet(2000);
      await tell("/shoot", { name });
    }
    await tell("/done", {});
  };
  start().catch((error) => tell("/failed", { error: `${error?.message ?? error}` }).catch(() => {}));
}

/** The page's script, for the app that reaches this Mac at `host`. */
export const pictureScript = ({ host, controlPort, screens, language = "en" }) =>
  `${tapSource()}\n(${pageDriver})(${signInPage}, ${JSON.stringify({
    control: `http://${host}:${controlPort}/shots`,
    group: `/app/groups/${DEV_FAMILY}`,
    password: PASSWORD,
    title: WORDS[language].title,
    // Jot reads a line into cards in English alone.
    cards: language === "en",
    screens: screens.map((screen) => ({ ...screen, jot: screen.jot?.[language] })),
  })});`;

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
export async function pictureServer({ port, controlPort, shoot, putBack }) {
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
    if (request.url === "/shots/hide-todos") {
      try {
        hideTodos(putBack);
      } catch (error) {
        // Ends the run by its own way out, which puts the rows back.
        end(`the todos: ${error.message}`);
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
