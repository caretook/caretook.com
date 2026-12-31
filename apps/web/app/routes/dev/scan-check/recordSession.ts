import type { Reading, ScannedField } from "@caretook/data/domain";
import type { CheckField } from "~/lib/medications/labelCheck";
import type { RecordedNames, RecordingHeader, RecordingMode, ScanRecording } from "~/lib/scan/recording";
import type { OnSaw, ScanSaw } from "~/lib/scan/scanSaw";

import { isAmount, isOff, scannedKey } from "~/lib/medications/labelCheck";
import { recorder } from "~/lib/scan/recording";

// One recorded scan, from the scanner's opening to its save (record.tsx): what the scanner says it saw, what was
// tapped, and what the person changed in the check after it.

const NOTHING: Reading = { values: {}, unsure: [] };
/** Today where the phone is, as the label's reader takes a fill date against it. */
const today = () => {
  const at = new Date();
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

type Values = Partial<Record<CheckField, string>>;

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
  const keeper = recorder({ day: today(), fields: [], header, mode, opened: now() });
  const note = (what: string, more?: object) => keeper.note(now(), what, more);
  let reading = NOTHING;
  let dropped = false;
  let begun = false;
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
    } else if (seen.saw === "lit") {
      light(seen.on);
    } else if (seen.saw === "done") {
      note("done", { cue });
    } else if (seen.saw === "made") {
      // What it starts with is what there is now, not when the recorder opened.
      keeper.fresh();
    } else if (seen.saw === "fresh") {
      dropped = true;
      keeper.fresh();
      note("fresh");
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
    names: (names: RecordedNames, loading: boolean) => {
      keeper.names(names);
      note("names", { ...names, loading });
    },
    /** The camera said something, or a still was read: there is a scan to keep. */
    begun: () => begun,
    coded: () => keeper.code() !== undefined,
    reading: () => reading,
    tapped: (target: EventTarget | null) => {
      const on = nameOf(target);
      if (on) note("tap", { on });
    },
    /** The check opened on these values. */
    checks: (values: Values) => {
      opened = last = values;
      note("check");
    },
    /** The check's values now: each that changed is kept, before and after. */
    checked: (values: Values) => {
      for (const field of new Set([...Object.keys(last), ...Object.keys(values)]) as Set<CheckField>)
        if ((last[field] ?? "") !== (values[field] ?? ""))
          note("corrected", { field, before: last[field] ?? "", after: values[field] ?? "" });
      last = values;
    },
    /** The label's fields the person changed in the check, against what it opened with. */
    corrected: (): ScannedField[] =>
      (Object.keys({ ...opened, ...last }) as CheckField[])
        .filter((field) => (opened[field] ?? "") !== (last[field] ?? ""))
        .flatMap((field) => (isAmount(field) || isOff(field) ? [] : scannedKey(field))),
    /** The recording, with a state for each of `fields`. A printed label's code says what is right: no marks. */
    finish: (fields: readonly ScannedField[], marks: readonly ScannedField[]): ScanRecording =>
      keeper.finish(reading, keeper.code() ? [] : marks, fields),
  };
}
