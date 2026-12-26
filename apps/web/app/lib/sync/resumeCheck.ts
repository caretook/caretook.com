// The database after a resume (B-1046). iOS can drop an app's IndexedDB
// connection while it sleeps; every read then waits for good, and the screen
// stays blank until the app is opened afresh. So when the page is shown again,
// one small read asks whether the database still answers. If it doesn't, the
// page reloads, which ends PowerSync's worker and opens the file anew. It
// never closes or clears the database: closing would wait on the same stuck
// read, and changes waiting to upload stay in the file.
//
// With something open or typed, or a reload the guard refuses (a second one
// within RELOAD_GUARD_MS, native, no session storage), `stuckDatabase` says so
// instead, for a notice with Reload.
//
// A page that waits for a reload anyway (`window.reloadOnReturn`: code of the
// frame that wouldn't load) gets it here too, as it's shown again, online and
// with nothing open or typed; at most once in CODE_GUARD_MS.
//
// `./client` re-exports it, so it loads with the database, not in the frame's chunks.
import { claimReload, type ReloadEnv } from "../app-shell/staleChunk";
import { anyUnsaved } from "../app-shell/unsaved";
import { stuckDatabase } from "./stuckDatabase";

/** How long a read may take before the database counts as stuck: a busy sync answers later than usual. */
export const ANSWER_WITHIN_MS = 8_000;
/** The least time between two automatic reloads of a tab, so it can't reload in a loop. */
export const RELOAD_GUARD_MS = 5 * 60_000;
/** The marker: when this tab last reloaded for a stuck database. */
const RELOAD_KEY = "caretook:resume-reload";
/** The least time between two reloads for missing code: a build that is really broken stays as it is for long. */
export const CODE_GUARD_MS = 60 * 60_000;
/** The marker: when this tab last reloaded for missing code. */
const CODE_KEY = "caretook:code-reload";

/** The parts of `Document` the check watches (a parameter, so tests pass a fake). */
export type ResumePage = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

const NOT_TEXT = [
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
];
const TEXT_FIELD = [
  `input${NOT_TEXT.map((type) => `:not([type="${type}"])`).join("")}`,
  "textarea",
  '[contenteditable]:not([contenteditable="false"])',
].join(", ");

/** The selects someone changed on this page. */
type Picked = Pick<WeakSet<Element>, "has">;

/**
 * Whether a form's control is off its default: a select, a tick, a radio or a
 * picked file. React sets a tick's default as it mounts, controlled or not, but
 * marks no default option on a controlled select: that one counts as changed
 * once someone picked in it (`watchPicked`), the first value again included.
 */
const isChanged = (control: Element, picked: Picked) => {
  if (control instanceof HTMLSelectElement) {
    const options = [...control.options];
    return options.some((o) => o.defaultSelected)
      ? options.some((o) => o.selected !== o.defaultSelected)
      : picked.has(control);
  }
  return (
    control instanceof HTMLInputElement &&
    (control.checked !== control.defaultChecked || !!control.files?.length)
  );
};

/**
 * Whether a reload could lose something: a dialog or sheet open, a text field
 * focused, text in one, a form's changed control (outside a form, a tick or
 * a choice saves at once), or something held off the screen (`addUnsaved`).
 */
const openOrTyped = (picked: Picked) => {
  if (anyUnsaved()) return true;
  if (document.querySelector('dialog[open], [role="dialog"]')) return true;
  if (document.activeElement?.closest(TEXT_FIELD)) return true;
  if ([...document.forms].some((form) => [...form.elements].some((control) => isChanged(control, picked))))
    return true;
  return [...document.querySelectorAll(TEXT_FIELD)].some((field) =>
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
      ? field.value !== ""
      : !!field.textContent?.trim(),
  );
};

/** Remembers each select changed on the document (none on the server), until `stop`. */
const watchPicked = () => {
  const picked = new WeakSet<Element>();
  if (typeof document === "undefined") return { picked, stop: () => undefined };
  const onChange = ({ target }: Event) => {
    if (target instanceof HTMLSelectElement) picked.add(target);
  };
  document.addEventListener("change", onChange, true);
  return { picked, stop: () => document.removeEventListener("change", onChange, true) };
};

type ResumeOptions = Pick<ReloadEnv, "build" | "storage"> & {
  /** One small read of a real table (a bare `select 1` may never touch storage). */
  read: () => Promise<unknown>;
  page: ResumePage;
  reload: () => void;
  now?: () => number;
  busy?: () => boolean;
  /** Whether the page waits for a reload to get code that wouldn't load. */
  codeMissing?: () => boolean;
};

/**
 * Checks the database each time `page` is shown again, one check at a time:
 * stuck is a read that failed twice or gave no answer within
 * `ANSWER_WITHIN_MS`. Hiding the page drops the check. Returns the stop, which
 * clears `stuckDatabase` too.
 */
export const watchResume = ({
  read,
  page,
  storage,
  build,
  reload,
  now = () => Date.now(),
  busy,
  codeMissing = () => !!window.reloadOnReturn && navigator.onLine,
}: ResumeOptions): (() => void) => {
  const { picked, stop: stopPicked } = watchPicked();
  const isBusy = busy ?? (() => openOrTyped(picked));
  let stopped = false;
  /** Ends the running check without a verdict. */
  let drop: (() => void) | null = null;

  const check = () => {
    const timer = setTimeout(() => stuck(`no answer in ${ANSWER_WITHIN_MS} ms`), ANSWER_WITHIN_MS);
    const end = () => {
      clearTimeout(timer);
      if (drop === end) drop = null;
    };
    drop = end;
    const stuck = (reason: string) => {
      if (drop !== end) return;
      end();
      console.error(`Local database stuck after a resume: ${reason}`);
      if (!isBusy() && claimReload({ build, storage, now: now() }, RELOAD_KEY, RELOAD_GUARD_MS)) reload();
      else stuckDatabase.set(now());
    };
    const answered = () => {
      end();
      // Late or not, even from an earlier check: the database answers.
      if (!stopped) stuckDatabase.set(null);
    };
    const failed = (error: unknown) => {
      if (!stopped) console.error("Local query failed after a resume", error);
    };
    read()
      .catch((error: unknown) => {
        failed(error);
        return stopped ? undefined : read();
      })
      .then(answered, (error: unknown) => {
        failed(error);
        stuck("the read failed twice");
      });
  };

  const onVisibility = () => {
    drop?.();
    if (page.visibilityState !== "visible") return;
    if (codeMissing() && !isBusy() && claimReload({ build, storage, now: now() }, CODE_KEY, CODE_GUARD_MS))
      reload();
    else check();
  };
  page.addEventListener("visibilitychange", onVisibility);
  return () => {
    stopped = true;
    page.removeEventListener("visibilitychange", onVisibility);
    stopPicked();
    drop?.();
    stuckDatabase.set(null);
  };
};
