import type { Reading } from "@caretook/data/domain";
import type { CheckField } from "~/lib/medications/labelCheck";
import type {
  RecordedKind,
  RecordedNames,
  RecordedPhoto,
  RecordingHeader,
  RecordingMode,
  ScanRecording,
} from "~/lib/scan/recording";
import type { OnSaw, ScanSaw } from "~/lib/scan/scanSaw";

import { scannedKeys } from "~/lib/medications/labelCheck";
import { recorder } from "~/lib/scan/recording";

// One recorded scan, from the scanner's opening to its save (record.tsx): what the scanner says it saw, what was
// tapped, and what the person changed in the check after it. Its photos are held beside it until it is kept.

const NOTHING: Reading = { values: {}, unsure: [] };
/** Today where the phone is, as the label's reader takes a fill date against it. */
const today = () => {
  const at = new Date();
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

type Values = Partial<Record<string, string>>;
/** A photo as it is held until the recording is saved, which names its file. */
export type HeldPhoto = { picture: Blob; seen: Omit<RecordedPhoto, "file" | "bytes" | "sha256"> };
/** What the food's check holds that no package says: how much they had, and when. */
export const OF_THE_MEAL: readonly string[] = ["had", "at"];
const printed = (values: Values) =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !OF_THE_MEAL.includes(key)));

/** What a tap was on, by the words on it. A file input's is the scanner's own click. */
const nameOf = (target: EventTarget | null) => {
  const on = target instanceof Element ? target.closest("button, a, label, summary, input, textarea") : null;
  if (!on || (on instanceof HTMLInputElement && on.type === "file")) return null;
  const words = (one: Element | null) => one?.textContent.trim().replace(/\s+/g, " ") ?? "";
  const said = on.getAttribute("aria-label") ?? words(on);
  return (said || words(on.closest("label")) || on.tagName.toLowerCase()).slice(0, 80);
};

export type RecordSession = ReturnType<typeof recordSession>;

export function recordSession({ mode, header }: { mode: RecordingMode; header: RecordingHeader }) {
  const now = () => performance.now();
  const opens = now();
  const keeper = recorder({ day: today(), fields: [], header, mode, opened: opens });
  const note = (what: string, more?: object) => keeper.note(now(), what, more);
  let reading = NOTHING;
  let dropped = false;
  let begun = false;
  const photos: HeldPhoto[] = [];
  /** What it was read as, once its check opened. */
  let of: RecordedKind | null = null;
  let cue: Extract<ScanSaw, { saw: "says" }>["cue"] = null;
  let lit: boolean | null = null;
  /** The light went on or out. The phone tells a tap's twice over, as it goes out and as the answer: kept once. */
  const light = (on: boolean) => {
    if (on !== lit) note("lit", { on });
    lit = on;
  };
  /** The check's values as it opened, and as they last were. */
  let opened: Values = {};
  let last: Values = {};

  const saw: OnSaw = (seen) => {
    if (seen.saw === "view") {
      // What was read before the scan started over is no reading of this one.
      if (dropped) reading = NOTHING;
      dropped = false;
      begun = true;
      keeper.see(seen.text, seen.at, now());
    } else if (seen.saw === "read") {
      if (keeper.readAt(seen.at, seen.known) !== null) reading = seen.reading;
    } else if (seen.saw === "still") {
      reading = seen.reading;
      dropped = false;
      begun = true;
      keeper.still(seen.text, seen.photo);
      note("still", { photo: seen.photo });
    } else if (seen.saw === "photo") {
      const { saw: what, picture, ...more } = seen;
      begun = true;
      const at = Math.round(now() - opens);
      photos.push({ picture, seen: { at, lit, ...more } });
      note(what, { n: photos.length, live: seen.live, taken: seen.taken, byItself: !!seen.byItself });
    } else if (seen.saw === "use") {
      note("use", { n: photos.length, as: seen.as });
    } else if (seen.saw === "lit") {
      light(seen.on);
    } else if (seen.saw === "done") {
      note("done", { cue });
    } else if (seen.saw === "made") {
      // What it starts with is what there is now, not when the recorder opened.
      keeper.fresh();
    } else if (seen.saw === "fresh") {
      dropped = true;
      keeper.fresh(seen.last);
      note("fresh", seen.last && { last: true });
    } else if (seen.saw === "on") {
      keeper.goOn(seen.at);
      note("on");
    } else if (seen.saw === "camera") {
      if (seen.reader) header.reader = seen.reader;
      note("camera", typeof seen.state === "object" ? seen.state : { state: seen.state });
    } else {
      const { saw: what, ...more } = seen;
      if (seen.saw === "says") cue = seen.cue;
      note(what, more);
    }
  };
  return {
    mode,
    saw,
    note,
    light,
    /** The name lists there are now, and whether the long one of medicines is on its way. */
    names: (names: RecordedNames, loading: boolean, foods?: number) => {
      keeper.names(names);
      note("names", { ...names, loading, ...(foods !== undefined && { foods }) });
    },
    /** The camera said something, or a still was read: there is a scan to keep. */
    begun: () => begun,
    coded: () => keeper.code() !== undefined,
    reading: () => reading,
    /** What was read: as its check said, else a food where its panel was read. */
    of: (): RecordedKind => of ?? ("item" in reading.values ? "nutritionLabel" : "medicationLabel"),
    photos: (): readonly HeldPhoto[] => photos,
    tapped: (target: EventTarget | null) => {
      const on = nameOf(target);
      if (on) note("tap", { on });
    },
    /** The check opened on these values, `asked` of those it was not sure of. A food's are its reading too. */
    checks: (kind: RecordedKind, values: Values, asked: readonly string[] = []) => {
      of = kind;
      opened = last = values;
      if (kind === "nutritionLabel")
        reading = {
          values: printed(values),
          unsure: asked.filter((key) => !OF_THE_MEAL.includes(key)),
        };
      note("check", { kind, values, asked });
    },
    /** The check's values now: each that changed is kept, before and after. */
    checked: (values: Values) => {
      for (const field of new Set([...Object.keys(last), ...Object.keys(values)]))
        if ((last[field] ?? "") !== (values[field] ?? ""))
          note("corrected", { field, before: last[field] ?? "", after: values[field] ?? "" });
      last = values;
    },
    /** The fields the person changed in the check, against what it opened with. */
    corrected: (): string[] => {
      const changed = Object.keys(printed({ ...opened, ...last })).filter(
        (field) => (opened[field] ?? "") !== (last[field] ?? ""),
      );
      return of === "nutritionLabel" ? changed : (changed as CheckField[]).flatMap(scannedKeys);
    },
    /** The recording, with a state for each of `fields`. A printed label's code says what is right: no marks. */
    finish(fields: readonly string[], marks: readonly string[]): ScanRecording {
      return { ...keeper.finish(reading, keeper.code() ? [] : marks, fields), of: this.of() };
    },
  };
}
