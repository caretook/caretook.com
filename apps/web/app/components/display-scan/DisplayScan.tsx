import type { DisplayKind } from "@caretook/data/domain";
import type { VitalReading } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { ReviewCards } from "~/components/scan/ReviewCards";
import type { ReviewField, ReviewSaved } from "~/components/scan/ScanReview";
import type { CheckKey, CheckValues } from "~/lib/scan/displayCheck";
import type { KeptDisplays, QueuedDisplay } from "~/lib/scan/displayQueue";
import { setDisplaysWaiting } from "~/lib/scan/displaysWaiting";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";

import { common, labelWords, scan as scanText, timelineForms } from "@caretook/data/i18n";
import { vital, vitalField } from "@caretook/data/labels/vitals";
import { BP_ORDER_MESSAGE, fieldRange, fieldUnitLabel } from "@caretook/data/schema";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { optionsOf, StartOver } from "~/components/scan/reviewParts";
import { ScanReview } from "~/components/scan/ScanReview";
import { PhotoLead, ScanRow, ScanRowGone } from "~/components/scan/ScanRow";
import { toast } from "~/components/ui";
import { RECENT_UNDO_TOAST_MS } from "~/lib/app-shell/recentActions";
import { formatNumber, formatTime } from "~/lib/core/format";
import { messageText } from "~/lib/i18n/messageText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { displayAnswers, showsNoHeartRate } from "~/lib/scan/displayAnswers";
import {
  ASK,
  CHECK_FIELDS,
  checkReadings,
  checkRefusal,
  checkRow,
  hasField,
  kindOf,
  numbersOf,
  READING,
  rowUnits,
  shortOf,
  specOf,
  unitOf,
  VITAL_OF,
} from "~/lib/scan/displayCheck";
import {
  displayQueue,
  displaysAside,
  displaysAway,
  endDisplaysAside,
  holdDisplays,
  setDisplaysAside,
} from "~/lib/scan/displayQueue";
import { DEVICE_KINDS, useDisplayMissing, useDisplayReads } from "~/lib/scan/displayRead";
import { standingValues } from "~/lib/scan/reviewRows";
import { DisplayCamera } from "./DisplayCamera";
import { DisplayWhy } from "./DisplayWhy";

/** One photo's checked reading: what it saves, and when the photo was taken. */
export type ScannedReading = { readings: VitalReading[]; at: number };

const RULES: ReviewRules<CheckKey> = { name: "kind", isHere: () => false, same: () => "" };

/**
 * The kinds this phone reads, for the queues, which ask as each photo comes: a queue set aside outlives the place
 * that made it, and the phone is the same for every place.
 */
let readsNow: readonly DisplayKind[] = [];

/** A device's photo as the place's list draws it: one row among the other scans (`ScanRow`). */
export type DisplayRow = {
  id: number;
  /** When it was taken: where it stands among the place's other scans. */
  at: number;
  /** Its picture, to draw small. */
  url: string | undefined;
  reading: boolean;
  /** What it is ("Blood pressure"), or that it is still read. */
  name: string;
  /** What was read ("128/82 · pulse 64"), or the photo's time while there is nothing to say yet. */
  under: string;
  /** Its check has something to look at: a number in doubt or missing, or no device told. */
  doubt: boolean;
  onRemove: () => void;
  /** The x took it away: its Undo stands in its place for a while. */
  gone?: { said: string; onUndo: () => void };
};
/** The devices' check as one step of a place's walk through everything scanned. */
export type DisplayWalk = {
  step?: { at: number; of: number };
  /** Saved, or nothing was left in it to save: the walk's next step. */
  onNext: () => void;
  onSkip?: () => void;
  /** Cancel, or Take another: the walk ends, the photos still rows. */
  onCancel: () => void;
};

/** The way in for a place with a camera of its own: see `DisplayScan`. */
export type DisplayDoor = {
  /** `seen`: the device the words round its screen named, where the place read them. */
  /** `at`: when it was taken, where that isn't now (it was read for words first). */
  onPhoto: (picture: Blob, seen?: DisplayKind | null, at?: number) => void;
  /** Its photos, oldest first, those just taken away among them (`gone`). */
  rows: readonly DisplayRow[];
  /** How many wait for their check. */
  count: number;
  /** The same as it is this moment, for a handler that can't wait for a render (one that runs as a Save ends). */
  left: () => number;
  /** Opens their one check; inside a walk, as its step. */
  onCheck: (walk?: DisplayWalk) => void;
  /**
   * The check is up. A place whose live camera runs behind the page takes its camera's screen down meanwhile:
   * all but that screen is hidden while it runs (`data-camera-behind`), the check with it.
   */
  checking: boolean;
};

/** What opens the scan, drawn by the place it stands in. */
const Opener = ({
  draw,
  open,
  door,
}: {
  draw: (open: () => void, door: DisplayDoor) => ReactNode;
  open: () => void;
  door: DisplayDoor;
}) => draw(open, door);

/**
 * The scan of health devices' screens, whole: the camera that stays open (a tap a device, each "got" at once and
 * read behind it), a row for each photo taken, and the shared check (`ScanReview`, as cards): a photo a card, each
 * number beside its photo, a "?" where one wasn't read, one Save. Every photo is its own reading at its own
 * time; nothing is saved before Save, and no photo outlives it: they live in memory until Save, or until the
 * toast that follows Cancel has gone (its Undo opens the check again).
 *
 * It is the same on every phone and the web. The kinds this phone reads (`useDisplayReads`) come to the check with
 * their numbers; any other kind's card comes empty, beside its photo, to type, with one line on why the phone
 * reads none (`useDisplayMissing`).
 *
 * `children` draws what opens it (the place's own button or menu item). No place says which device: every
 * door opens the same camera and takes any of the four kinds (`DEVICE_KINDS`).
 *
 * A place with a camera of its own (Jot's scanner) takes `door` instead of opening this one: its photos of
 * devices come in by `door.onPhoto`, it draws `door.rows` among its other scans (one list, B-4059), and
 * `door.onCheck` opens the same check over it. There, Take another and Cancel go back to the place with the
 * photos kept (no toast: one would lie under the scanner), Save takes the saved ones out of the list, and a
 * photo still read at Save is left behind as a row: it never holds up the others.
 */
/** What a person had done with the photos set aside: those taken out, and the check's rows as typed. */
type Left = {
  gone: readonly number[];
  kept: readonly ReviewRow<CheckKey>[] | null;
};

export function DisplayScan({
  save,
  onSaved,
  aside,
  stays,
  onAnother,
  children,
}: {
  /** Saves every reading or none. */
  /** `left`: how many photos in the check it goes without, for nobody finished them. */
  save: (readings: readonly ScannedReading[], left: number) => Promise<ReviewSaved>;
  onSaved?: (count: number) => void;
  /**
   * For a place that may close for a while and come back (Jot, for a medicine's full form): whose photos these
   * are. Closed that way (`leaveDisplaysFor`), the photos are set aside under it, in memory, with what the
   * person did so far (those taken out, the numbers typed), and taken up again when the place is back; closed
   * any other way they go, as everywhere.
   */
  aside?: string;
  /**
   * With `aside`: the photos wait as rows of the place's own list (Jot's), so they are set aside however the
   * place closes, as the list's other rows wait, in memory, until the person is back.
   */
  stays?: boolean;
  /** "Take another" in a check opened over the place's camera: the place opens that camera if it is down. */
  onAnother?: () => void;
  children: (open: () => void, door: DisplayDoor) => ReactNode;
}) {
  const t = useText(scanText);
  const kit = useText(common);
  const formWords = useText(timelineForms);
  const words = useWords();
  /** What this place set aside when it last closed for a while: gone on with. */
  const [held] = useState(() =>
    aside ? (displaysAside(aside) as KeptDisplays<Left> | undefined) : undefined,
  );
  const reads = useDisplayReads();
  const missing = useDisplayMissing();
  useEffect(() => {
    readsNow = reads;
  }, [reads]);
  const [queue] = useState(() => held?.queue ?? displayQueue({ reads: () => readsNow }));
  const items = useSyncExternalStore(queue.subscribe, queue.items, queue.items);
  const [view, setView] = useState<"camera" | "check" | null>(null);
  /** The check was opened from a place's own camera (`door`): it goes back there, not to this camera. */
  const [hosted, setHosted] = useState(false);
  /** Each photo's picture to draw, by its id; and the photos the person took out. */
  const [urls, setUrls] = useState<Readonly<Record<number, string>>>(() =>
    Object.fromEntries(held?.urls ?? []),
  );
  const [gone, setGone] = useState<readonly number[]>(held?.left.gone ?? []);
  const goneNow = useRef(gone);
  useEffect(() => {
    goneNow.current = gone;
  }, [gone]);
  /** The photos that wait now, as the queue holds them: a saved one that kept its place has no picture left. */
  const leftNow = () =>
    queue.items().filter((one) => one.picture.size > 0 && !goneNow.current.includes(one.id));
  /** Photos the list's x took away, while their Undo stands in the list. */
  const [struck, setStruck] = useState<readonly number[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  /** The walk the hosted check is a step of, while it is up. */
  const [walk, setWalk] = useState<DisplayWalk | null>(null);
  /** The photos the Save under way writes. */
  const saving = useRef<readonly number[]>([]);
  /** The photo taken out last, while the check that says so with its Undo stays open. */
  const [removed, setRemoved] = useState<number | null>(null);
  /** The check's rows as the person left them for one more photo. */
  const [kept, showKept] = useState<readonly ReviewRow<CheckKey>[] | null>(held?.left.kept ?? null);
  /** The same at once: a check taken away with its place hands its rows over when nothing renders any more. */
  const keptNow = useRef(kept);
  const setKept = (rows: typeof kept) => {
    keptNow.current = rows;
    showKept(rows);
  };
  /** Opened anew each time, so it takes the rows kept. */
  const [look, setLook] = useState(0);
  const made = useRef<Map<number, string> | null>(null);
  const drawn = () => (made.current ??= new Map(held?.urls));
  /** The photos Cancel left, until its toast goes: `undone` once its Undo brought them back. */
  const dropped = useRef<{ undone: boolean } | null>(null);

  const clear = () => {
    queue.clear();
    for (const url of drawn().values()) URL.revokeObjectURL(url);
    drawn().clear();
    dropped.current = null;
  };
  const forget = () => {
    clear();
    setUrls({});
    setGone([]);
    setStruck([]);
    setRemoved(null);
    setKept(null);
  };
  // Leaving the place lets every photo go, unless it leaves only for a while: then they are set aside.
  const live = items.filter((one) => !gone.includes(one.id));
  const leaving = useEffectEvent(() => {
    // An Undo standing in the list goes with the list: what was taken out stays out, as a line's does.
    for (const timer of timers.current.values()) clearTimeout(timer);
    timers.current.clear();
    const drop = dropped.current && !dropped.current.undone ? dropped.current : null;
    // Photos this camera's own Cancel dropped are on their way out already: they are not kept.
    const away = !!aside && displaysAway(aside);
    if (!aside || !(away || stays) || !live.length || drop) {
      clear();
      if (aside) setDisplaysWaiting(aside, 0);
      return endDisplaysAside(queue);
    }
    // With them goes what the person did so far: the photos taken out, and the numbers typed in the check
    // before "Take another" (a row is its photo's place in the queue, so no photo leaves it here).
    setDisplaysAside(aside, { queue, urls: drawn(), left: { gone, kept: keptNow.current } satisfies Left });
    // Said again here: the last count had the rows whose Undo went with the list.
    setDisplaysWaiting(aside, live.length);
  });
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    // Forgotten with the person's other data while it is up: emptied where it stands, so nothing is set aside.
    const letGoOfQueue = holdDisplays(queue);
    return () => {
      letGoOfQueue();
      here.current = false;
      if (!aside) return leaving();
      // A place that sets photos aside lets go only once it is truly gone: an effect run again at once (as
      // React's strict mode does in development) must not drop the photos it has just taken up.
      queueMicrotask(() => {
        if (!here.current) leaving();
      });
    };
  }, [queue]); // eslint-disable-line react-hooks/exhaustive-deps

  // What stands round the place hears how many wait (Jot's sheet holds its list while any does).
  // A row the x took away counts while its Undo stands in its place, and so does a card taken out in the check
  // while the check is up with its Undo: with nothing else waiting the place would close under that Undo.
  const undoable = (id: number) => struck.includes(id) || (view === "check" && id === removed);
  const listed = items.filter((one) => !gone.includes(one.id) || undoable(one.id)).length;
  useEffect(() => {
    if (aside) setDisplaysWaiting(aside, listed);
  }, [aside, listed]);

  const found = useMemo(() => items.map(checkRow), [items]);
  const photoOf = (row: ReviewRow<CheckKey>): QueuedDisplay | undefined => items[row.id];

  const open = () => {
    // Photos an earlier Cancel left are gone once a new scan starts.
    if (dropped.current) forget();
    setHosted(false);
    setView("camera");
  };
  const take = (picture: Blob, seen?: DisplayKind | null, at?: number) => {
    const id = queue.add(picture, undefined, seen, at);
    // Said at once, not after a render: the row this photo had before may go in the same breath, and a place that
    // stands only while something waits would close, and let the photo go.
    if (aside) setDisplaysWaiting(aside, leftNow().length);
    const url = URL.createObjectURL(picture);
    drawn().set(id, url);
    setUrls((now) => ({ ...now, [id]: url }));
  };
  const check = () => {
    setRemoved(null);
    setLook((now) => now + 1);
    setView("check");
  };
  /** Cancel leaves at once, asking nothing: the photos wait behind a toast whose Undo opens the check again. */
  const leave = () => {
    setView(null);
    // Over a place's own camera the photos stay in its list: nothing is dropped, so nothing is to undo.
    if (hosted) {
      setWalk(null);
      return walk?.onCancel();
    }
    if (!live.length) return forget();
    const mine = { undone: false };
    dropped.current = mine;
    toast({
      message: t("display.dropped", { count: live.length }),
      undo: () => {
        if (dropped.current !== mine) return;
        mine.undone = true;
        dropped.current = null;
        check();
      },
      onClose: () => {
        if (dropped.current === mine && !mine.undone) forget();
      },
    });
  };

  const name = (kind: DisplayKind) => labelWords({ vital }, VITAL_OF[kind], words);
  const fields = useMemo(
    (): ReviewField<CheckKey>[] => [
      ...CHECK_FIELDS.map((key): ReviewField<CheckKey> => ({
        key,
        label:
          key === "systolic" || key === "diastolic"
            ? labelWords({ vitalField }, `bloodPressure_${key}`, words)
            : labelWords({ vital }, key, words),
        input: "number",
        maxLength: 6,
        shows: (values) => hasField(values, key),
      })),
      {
        key: "unit",
        label: t("display.unit"),
        options: [
          { value: "lb", label: "lb" },
          { value: "kg", label: "kg" },
        ],
        shows: (values) => kindOf(values) === "scale",
      },
    ],
    [words, t],
  );

  /** The vitals form's own words for a number outside a field's hard limits, in the row's unit. */
  const outOfRange = (key: Exclude<CheckKey, "kind" | "unit">, values: CheckValues) => {
    const spec = specOf(key);
    const units = rowUnits(values);
    const { min, max } = fieldRange(spec, units);
    const bounds = { min: formatNumber(min, 3, words.language), max: formatNumber(max, 3, words.language) };
    const unit = fieldUnitLabel(spec, units);
    const range = unit
      ? formWords("issues.range.unit", { ...bounds, unit })
      : formWords("issues.range.plain", bounds);
    return formWords(spec.integer ? "issues.enter.whole" : "issues.enter.number", { range });
  };

  const cards: ReviewCards<CheckKey> = {
    state: (row) => (row.values.kind === READING ? "reading" : row.values.kind === ASK ? "ask" : "read"),
    gone: (row) => {
      const photo = photoOf(row);
      return !photo || gone.includes(photo.id);
    },
    picture: (row) => {
      const url = urls[photoOf(row)?.id ?? -1];
      return url ? { url, alt: t("display.photoAlt") } : null;
    },
    when: (row) => {
      const photo = photoOf(row);
      return photo ? formatTime(new Date(photo.takenAt).toISOString(), words.language) : "";
    },
    line: ({ values }) =>
      [numbersOf(values), values.heartRate && t("display.lineHeartRate", { value: values.heartRate })]
        .filter(Boolean)
        .join(" · "),
    unit: (key, row) => {
      if (key === "spo2") return "%";
      const unit = unitOf(row.values);
      if (key === "temperature") return unit ? `°${unit}` : undefined;
      return key === "weight" ? unit : undefined;
    },
    questions: (row) => {
      const standing = standingValues(row);
      return fields.flatMap((field) => {
        const { key, label, maxLength, shows } = field;
        const options = optionsOf(field, row.values);
        if (key === "kind" || !shows?.(row.values)) return [];
        const asked = {
          key,
          ask: t(`display.ask.${key}`),
          label: typeof label === "string" ? label : label(row.values),
          maxLength,
        };
        if (options || key === "unit")
          return { ...asked, answers: options ?? [], only: true as const, needed: true as const };
        const answers = displayAnswers(photoOf(row), key, { ...standing, [key]: row.values[key] });
        if (key === "heartRate" && showsNoHeartRate(photoOf(row))) return [];
        return {
          ...asked,
          answers: answers.map((value) => ({ value })),
          ...(!answers.length && { typed: true as const }),
          inputMode: "decimal" as const,
          // A device may show no heart rate: its reading stands without one.
          ...(key === "heartRate" ? { none: t("display.leaveOut") } : { needed: true as const }),
        };
      });
    },
    refuse: (key, value, values) => {
      const why = checkRefusal(key, value, values);
      if (!why || key === "kind" || key === "unit") return null;
      return why === "order" ? messageText(BP_ORDER_MESSAGE, words.language) : outOfRange(key, values);
    },
    ready: (values) => checkReadings(values).length > 0,
    ask: {
      label: t("display.which"),
      choices: DEVICE_KINDS.map((kind) => ({ id: kind, label: name(kind) })),
      change: true,
      onPick: (row, id) => {
        const photo = items[row];
        const kind = DEVICE_KINDS.find((one) => one === id);
        if (photo && kind) queue.as(photo.id, kind);
      },
    },
    remove: {
      label: () => t("display.remove"),
      onPress: (row) => {
        const id = items[row]?.id;
        if (id === undefined) return;
        // A small remove is undone, not confirmed.
        setGone((now) => [...now, id]);
        setRemoved(id);
      },
    },
    removed:
      removed === null
        ? null
        : {
            said: t("display.removed"),
            undo: kit("kit.undo"),
            onUndo: () => {
              setGone((now) => now.filter((one) => one !== removed));
              setRemoved(null);
            },
          },
    // A step of a walk has the walk's ways on only (Cancel, Skip, Save): four buttons wrap on a phone.
    another: walk
      ? undefined
      : {
          label: t("display.another"),
          onPress: () => {
            setView(hosted ? null : "camera");
            if (!hosted) return;
            // Over a place's camera, the place sees to it that its camera is up for the next photo; a walk ends.
            onAnother?.();
          },
        },
    // Over a place's list a photo still read stays a row there: Save takes the others and waits for none.
    behind: hosted,
    aside: kit("time.today"),
    reading: t("display.readingNumbers"),
  };

  const reading = live.filter((one) => one.state === "reading").length;
  /** A photo nobody tried to read, for this phone doesn't: never said to be read, or not read. */
  const untried = (one: QueuedDisplay) =>
    one.state === "missed" && (one.why === "typed" || (one.why === "kind" && !reads.length));
  const count =
    !reading && live.some((one) => one.state === "missed")
      ? t("display.taken", { count: live.length })
      : live.length === 1
        ? t(reading ? "display.oneReading" : "display.oneRead")
        : reading
          ? t("display.manyReading", { count: live.length, reading })
          : t("display.manyRead", { count: live.length });

  /** The check over a place's own camera: it goes back there, by a row's tap as by the place's Done (B-3966). */
  const checkHosted = (step?: DisplayWalk) => {
    setHosted(true);
    setWalk(step ?? null);
    check();
  };
  /** The list's x: the photo is out at once, and its Undo stands in its place for as long as any Undo. */
  const strike = (id: number) => {
    setGone((now) => [...now, id]);
    setStruck((now) => [...now, id]);
    // One timer a row: an x, its Undo and an x again start the Undo's time afresh.
    clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      setTimeout(() => setStruck((now) => now.filter((one) => one !== id)), RECENT_UNDO_TOAST_MS),
    );
  };
  /** `searched`: its words were looked for first (the place's own camera does), so nothing found is worth saying. */
  const rowOf = (one: QueuedDisplay, searched: boolean): DisplayRow => {
    const toType = untried(one) && !searched;
    const time = formatTime(new Date(one.takenAt).toISOString(), words.language);
    const kind = one.state === "reading" ? undefined : one.kind;
    const short = shortOf(one);
    const pulse = one.state === "read" ? one.named.values.heartRate : undefined;
    const title = kind
      ? name(kind)
      : t(one.state === "reading" ? "display.row.reading" : "display.row.photo");
    return {
      id: one.id,
      at: one.takenAt,
      url: urls[one.id],
      reading: one.state === "reading",
      name: title,
      under: short
        ? [short, ...(pulse === undefined ? [] : [t("display.row.pulse", { value: pulse })])].join(" · ")
        : // Still read, it is only a photo yet; read with no number, it says so beside the "?".
          one.state === "reading" || (untried(one) && kind)
          ? t("display.row.taken", { time })
          : !kind
            ? t(toType ? "display.row.toType" : "display.row.unknown", { time })
            : `${t("display.notRead")} · ${time}`,
      doubt:
        (one.state === "missed" && !toType) ||
        (one.state === "read" &&
          (!short || one.named.look.some((field) => field !== "heartRate" || !showsNoHeartRate(one)))),
      onRemove: () => strike(one.id),
      ...(struck.includes(one.id) && {
        gone: {
          said: t("jot.removed", { name: title }),
          onUndo: () => {
            setGone((now) => now.filter((id) => id !== one.id));
            setStruck((now) => now.filter((id) => id !== one.id));
            clearTimeout(timers.current.get(one.id));
          },
        },
      }),
    };
  };
  const listedRows = (searched: boolean) =>
    items
      .filter((one) => !gone.includes(one.id) || struck.includes(one.id))
      .map((one) => rowOf(one, searched));
  const rows = listedRows(false);
  /** What was taken, under this camera: the rows Jot's list has, the newest on top. */
  const taken = rows.length > 0 && (
    <div className="space-y-2" data-display-taken="">
      {live.length > 0 && (
        <p className="text-muted flex min-h-6 items-center gap-1.5 text-sm">
          {reading > 0 && <span aria-hidden="true" className="loading loading-spinner loading-xs" />}
          {count}
          <StartOver
            onPress={() => {
              // Each photo's row says it is gone, with its Undo, as its x does.
              for (const { id } of live) strike(id);
              // It goes with what it emptied: the focus goes to the way on.
              document.querySelector<HTMLElement>("[data-scan-screen=display] [data-scan-primary]")?.focus();
            }}
          />
        </p>
      )}
      <ul className="border-base-300 divide-base-300 rounded-box divide-y overflow-hidden border">
        {[...rows].reverse().map((row) => (
          <li key={row.id}>
            {row.gone ? (
              <ScanRowGone said={row.gone.said} onUndo={row.gone.onUndo} />
            ) : (
              <ScanRow
                lead={<PhotoLead url={row.url} reading={row.reading} />}
                name={row.name}
                under={row.under}
                doubt={row.doubt}
                onOpen={check}
                remove={{ label: t("jot.remove", { name: row.name }), onPress: row.onRemove }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
  const door: DisplayDoor = {
    onPhoto: (picture, seen, at) => {
      // Photos an earlier Cancel left are gone once a new one comes.
      if (dropped.current) forget();
      take(picture, seen, at);
    },
    rows: listedRows(true),
    count: live.length,
    left: () => leftNow().length,
    onCheck: checkHosted,
    checking: view === "check",
  };

  return (
    <>
      <Opener draw={children} open={open} door={door} />
      {view === "camera" && (
        <DisplayCamera
          onCancel={leave}
          onDone={live.length ? check : undefined}
          onPhoto={(picture) => take(picture)}
          examples={reads.length ? reads : undefined}
          strip={taken}
        />
      )}
      {view === "check" && (
        <ScanReview
          key={look}
          found={found}
          fields={fields}
          rules={RULES}
          words={{
            title: t("display.readings", { count: live.length }),
            add: () => t("display.save"),
            summary: (values) => {
              const kind = kindOf(values);
              return kind ? name(kind) : "";
            },
          }}
          cards={cards}
          first={
            missing && (
              <div className="pb-3">
                <DisplayWhy why={missing} checking />
              </div>
            )
          }
          kept={kept ?? undefined}
          keep={(rows) => setKept(rows)}
          step={walk?.step}
          onSkip={
            walk?.onSkip &&
            (() => {
              setView(null);
              setWalk(null);
              walk.onSkip?.();
            })
          }
          save={(rows, left) => {
            saving.current = rows.flatMap((row) => photoOf(row)?.id ?? []);
            return save(
              rows.map((row) => ({
                readings: checkReadings(row.values),
                at: photoOf(row)?.takenAt ?? Date.now(),
              })),
              left,
            );
          }}
          onSaved={(saved) => {
            setView(null);
            const wrote = saving.current;
            // A photo still read when the others were saved stays, a row in the place's list; so does one that
            // came while they were being written.
            if (hosted && leftNow().some((one) => !wrote.includes(one.id))) {
              setGone((now) => [...now, ...wrote]);
              // No photo outlives its Save: the saved ones' pictures go now, though their rows' places stay.
              queue.spend(wrote);
              for (const id of wrote) {
                const url = drawn().get(id);
                if (url) URL.revokeObjectURL(url);
                drawn().delete(id);
              }
              setUrls((now) =>
                Object.fromEntries(Object.entries(now).filter(([id]) => !wrote.includes(+id))),
              );
            } else forget();
            onSaved?.(saved);
            setWalk(null);
            walk?.onNext();
          }}
          onCancel={leave}
        />
      )}
    </>
  );
}
