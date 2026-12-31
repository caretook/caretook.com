// The "pair" pictures' page: what someone starts with (drawn here: a spoken
// line, a cuff's screen, a label, a list, a report) above what Caretook makes
// of it (a capture of the running app), in one near-square picture. Used by
// marketing-screenshots.mjs. Everything on them is made up; easy-entry-app.mjs
// gives the app these same drawings to read, so the two halves always match.
import { SCREENSHOT_FRAMES } from "../../apps/web/app/routes/marketing/site/screenshotFrames.ts";

/** What is said or typed into Jot: two everyday entries. */
export const JOT_SAID = "Blood pressure was 128 over 76. She walked to the mailbox.";

/** The cuff's numbers: systolic, diastolic, pulse. */
export const CUFF = { systolic: 128, diastolic: 76, pulse: 68 };

/** The pharmacy label's rows, top to bottom: a medicine Grandma Edie doesn't take yet. */
export const LABEL = {
  pharmacy: "Cornerstone Pharmacy",
  patient: "EDITH ASHGROVE",
  medicine: "OMEPRAZOLE 20 MG CAPSULES",
  directions: "Take 1 capsule by mouth every morning",
  count: "QTY: 30",
};

/** The printed list, in the order the app lists them: the last is one she already takes. */
export const LIST = [
  "Aspirin 81 mg every morning",
  "Atorvastatin 20 mg every evening",
  "Calcium with vitamin D 600 mg",
];

/** The paper from a visit: what it prints, and the summary its entry has, which says nothing the paper doesn't. */
export const PAPER = {
  title: "After-visit summary",
  day: "Visit date: 12/29/2026",
  lines: [
    "Physical therapy: balance is better.",
    "Walk 10 minutes twice a day.",
    "Heel raises, 10 in the morning.",
  ],
  summary: {
    en: "Her balance is better. Walk 10 minutes twice a day, and do 10 heel raises each morning.",
    es: "Su equilibrio ha mejorado. Caminar 10 minutos dos veces al día y hacer 10 elevaciones de talones cada mañana.",
  },
};

/** The words on the page itself, per language. */
const WORDS = {
  en: {
    saved: "After you check and save",
    check: "Ready for you to check",
    standIn: "Stand-in: not the real screen",
  },
  es: {
    saved: "Después de revisar y guardar",
    check: "Listo para que lo revises",
    standIn: "Provisional: no es la pantalla real",
  },
};

const MIC = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19v3M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/></svg>`;

/** Each picture's source half. @type {Record<string, (language: "en" | "es") => string>} */
const SOURCES = {
  // Spanish has no microphone: the line is typed.
  "easy-jot": (language) =>
    `<div class="said">${language === "en" ? `<span class="mic">${MIC}</span>` : ""}<p>${
      language === "en" ? `“${JOT_SAID}”` : `${JOT_SAID}<i class="caret"></i>`
    }</p></div>`,
  "easy-reading": () => `<div class="cuff"><div class="screen">
    <div><small>SYS<br>mmHg</small><b>${CUFF.systolic}</b></div>
    <div><small>DIA<br>mmHg</small><b>${CUFF.diastolic}</b></div>
    <div class="pulse"><small>PULSE<br>/min</small><b>${CUFF.pulse}</b></div></div>
    <span class="start">START</span></div>`,
  "easy-bottle":
    () => `<div class="bottle"><div class="label"><h1>${LABEL.pharmacy}</h1><p>${LABEL.patient}</p>
    <p class="big">${LABEL.medicine}</p><p>${LABEL.directions}</p><p class="low">${LABEL.count}</p></div></div>`,
  "easy-list": () =>
    `<div class="paper"><h1>Medication list</h1>${LIST.map((m) => `<p class="row">${m}</p>`).join("")}</div>`,
  "easy-paper": () =>
    `<div class="paper"><h1>${PAPER.title}</h1>${[PAPER.day, ...PAPER.lines]
      .map((line) => `<p class="row">${line}</p>`)
      .join("")}</div>`,
};

/**
 * A pair's page. The result, a picture of part of the app, fills the width
 * below the source, not shrunk, and fades out at the picture's foot: the screen
 * goes on, and no row ends cut through its words.
 * @param {string} name
 * @param {{ result: string, language: "en" | "es", standIn?: boolean }} options `result`: an image URL.
 */
export function pairPage(name, { result, language, standIn = false }) {
  const { width, height } = SCREENSHOT_FRAMES.pair;
  const words = WORDS[language];
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><style>
    :root { color-scheme: light dark; --page: #f3f0fa; --app: #fff; --ink: #27233a; --soft: #5d5775; --main: #5b3fa8; --line: #d9d2ea; }
    @media (prefers-color-scheme: dark) { :root { --page: #262231; --app: #1a1722; --ink: #f1eef9; --soft: #b9b2cf; --main: #c3b0f5; --line: #443d57; } }
    * { box-sizing: border-box; margin: 0; }
    body { width: ${width}px; height: ${height}px; overflow: hidden; display: flex; flex-direction: column;
      background: var(--page); color: var(--ink); font-family: Inter, system-ui, sans-serif; }
    .source { flex: none; padding: 14px 14px 0; }
    .then { flex: none; display: flex; align-items: center; justify-content: center; gap: 8px; height: 36px;
      font-size: 17px; font-weight: 600; color: var(--main); }
    .result { position: relative; flex: 1; min-height: 0; margin: 0 14px; overflow: hidden; background: var(--app);
      border: 1px solid var(--line); border-bottom: 0; border-radius: 16px 16px 0 0; }
    .result img { display: block; width: 100%; }
    .result::after { content: ""; position: absolute; inset: auto 0 0; height: 40px; background: linear-gradient(transparent, var(--page) 85%); }
    .stamp { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) rotate(-8deg); white-space: nowrap;
      padding: 6px 14px; border: 3px solid #b42318; border-radius: 8px; background: #fff; color: #b42318; font-size: 19px; font-weight: 700; }
    .said { display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 16px; background: var(--app); border: 1px solid var(--line); }
    .said p { font-size: 20px; line-height: 1.35; }
    .mic { flex: none; display: grid; place-items: center; width: 54px; height: 54px; border-radius: 50%; background: #5b3fa8; color: #fff; }
    .caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 2px; vertical-align: text-bottom; background: var(--main); }
    .cuff { display: flex; align-items: center; gap: 18px; padding: 12px 18px 12px 12px; border-radius: 22px; background: #e8eaee; box-shadow: inset 0 -5px 0 #c9cdd4; }
    .screen { flex: 1; padding: 6px 16px; border-radius: 10px; background: #c5cfbd; color: #1c241a; }
    .screen div { display: flex; align-items: center; justify-content: space-between; }
    .screen small { font-size: 11px; line-height: 1.2; font-weight: 600; }
    .screen b { font: 700 42px/1.08 "Courier New", monospace; letter-spacing: 2px; }
    .screen .pulse b { font-size: 30px; }
    .start { display: grid; place-items: center; width: 70px; height: 70px; border-radius: 50%; background: #2f5f9e; color: #fff; font-size: 13px; font-weight: 700; }
    .bottle { padding: 0 12px; border-radius: 12px; background: #c2600f; }
    .label { padding: 9px 14px; background: #fff; color: #1f2937; border-top: 7px solid #16803c; font-size: 16px; line-height: 1.38; }
    .label h1 { font-size: 18px; color: #166534; } .big { font-size: 19px; font-weight: 700; } .low { white-space: pre; font-size: 14px; }
    .paper { padding: 11px 16px; background: #fff; color: #1f2937; border-radius: 3px; box-shadow: 0 2px 8px rgb(0 0 0 / .2); font-family: Georgia, serif; }
    .paper h1 { display: flex; justify-content: space-between; align-items: baseline; font-size: 18px; margin-bottom: 4px; }
    .paper h1 small { font-size: 14px; font-weight: 400; }
    .row { font-size: 18px; line-height: 1.5; }
  </style><body>
  <div class="source">${SOURCES[name]?.(language) ?? ""}</div>
  <div class="then"><span>${["easy-jot", "easy-list", "easy-paper"].includes(name) ? words.saved : words.check}</span><span aria-hidden="true">↓</span></div>
  <div class="result"><img alt="" src="${result}">${standIn ? `<span class="stamp">${words.standIn}</span>` : ""}</div>
  </body></html>`;
}
