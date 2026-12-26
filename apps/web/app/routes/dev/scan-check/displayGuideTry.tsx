import type { DisplayKind } from "@caretook/data/domain";
import type { Box } from "~/lib/scan/displayPicture";
import type { QueuedDisplay } from "~/lib/scan/displayQueue";
import type { DisplayRead } from "~/lib/scan/displayRead";
import type { GuideAnswers, GuideAsker } from "./displayGuideRun";

import { DISPLAY_FIELDS } from "@caretook/data/domain";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DisplayCamera } from "~/components/display-scan/DisplayCamera";
import { Button } from "~/components/ui";
import { askPicture, dropPicture, holdPicture } from "~/lib/native/displayPhoto";
import { cutToOutline, uprightJpeg } from "~/lib/scan/displayPicture";
import { displayQueue } from "~/lib/scan/displayQueue";
import { readGuide, sharpness } from "./displayGuideRun";
import { GUIDE_SET } from "./displaySetNames";

// A try, in the label check alone: the camera for devices' screens that STAYS OPEN. One small outline for every
// device, the phone held back; each tap takes a photo inside the app, says "Got it" at once and frees the outline
// for the next device, while the photos are read behind it, one after another, by the app's own reader (the
// phone's model names each device). A strip shows each photo with how far it has come. Done shows them all, each
// beside what was read, with what the try measures: the still's size, the time from the tap to the photo in
// hand, and each reading's seconds.
//
// Two cuts are made of each still: which device it is is asked of a WIDE cut, where its body shows, and the
// numbers of the outline's own cut. Every photo is KEPT ON THE PHONE, in the check's own guarded folder, for the
// Mac to fetch: the whole still, both cuts, and what was asked and read, so a rule can be proved on them before
// the app gets it. Nothing is saved to a care group, and nothing leaves the phone but by that fetch.

const KINDS: readonly DisplayKind[] = ["cuff", "oximeter", "thermometer", "scale"];

/** How much room the wide cut leaves round the outline, in parts of its sides: the device's body in view. */
const WIDE_ROOM = 1;
/** The sharpness is measured on the cut drawn this wide at most, so it says the same of any camera. */
const SHARP_WIDTH = 640;

/** What the try knows of a photo beside the queue's own: for the measures. */
type Measure = {
  url: string;
  cut?: string;
  still?: number;
  tapMs?: number;
  began: number;
  seconds?: number;
  sharp?: number;
  /** Whether its files are on the phone: said under it. */
  kept?: boolean;
};
type KeepPlugin = {
  keep(options: { folder: string; id: string; said: object }): Promise<{ ok?: true; failed?: string }>;
  keepPicture(options: { folder: string; id: string; data: string }): Promise<{ ok?: true; failed?: string }>;
};
// The plugin goes in an object: a promise that gives Capacitor's proxy itself asks the proxy for `then`, which
// the phone takes for a call of a method it doesn't have.
let plugin: Promise<{ DisplaySets: KeepPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplaySets: registerPlugin<KeepPlugin>("DisplaySets"),
  })));

async function base64Of(picture: Blob) {
  const bytes = new Uint8Array(await picture.arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

/** How sharp a cut is (`sharpness`), measured on it drawn `SHARP_WIDTH` wide at most; nothing when it can't be drawn. */
async function sharpOf(picture: Blob): Promise<number | undefined> {
  try {
    const image = await createImageBitmap(picture);
    const scale = Math.min(1, SHARP_WIDTH / image.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const grey = new Uint8Array(canvas.width * canvas.height);
    for (let at = 0; at < grey.length; at += 1)
      grey[at] = Math.round(0.299 * data[at * 4]! + 0.587 * data[at * 4 + 1]! + 0.114 * data[at * 4 + 2]!);
    const sharp = sharpness(grey, canvas.width, canvas.height);
    canvas.width = canvas.height = 0;
    return sharp;
  } catch {
    return undefined;
  }
}

const ASKER: GuideAsker = {
  hold: async (picture) => holdPicture(await uprightJpeg(picture)),
  ask: askPicture,
  drop: dropPicture,
  now: () => performance.now() / 1000,
};

/** Keeps one photo's files on the phone. Answers whether all were written. */
async function keepPhoto(
  id: string,
  pictures: Record<"whole" | "wide" | "tight", Blob | undefined>,
  said: GuideAnswers,
  more: object,
): Promise<boolean> {
  try {
    const { DisplaySets: sets } = await load();
    let ok = true;
    for (const [name, picture] of Object.entries(pictures)) {
      if (!picture) continue;
      const kept = await sets.keepPicture({
        folder: GUIDE_SET.phone,
        id: `${id}-${name}`,
        data: await base64Of(picture),
      });
      ok &&= kept.ok === true;
    }
    const kept = await sets.keep({ folder: GUIDE_SET.phone, id, said: { ...said, ...more } });
    return ok && kept.ok === true;
  } catch {
    return false;
  }
}

/** A read photo's numbers on one line ("128 / 82 / 67"), a "?" for each the rules left to the person. */
const short = (one: QueuedDisplay): string => {
  if (one.state === "reading") return "…";
  if (one.state === "missed") return "?";
  const { values, look } = one.named;
  return DISPLAY_FIELDS[one.kind]
    .map((field) =>
      values[field] === undefined ? "?" : `${values[field]}${look.includes(field) ? "?" : ""}`,
    )
    .join(" / ");
};

const linesOf = (one: QueuedDisplay): string[] => {
  if (one.state === "reading") return ["Reading the numbers…"];
  if (one.state === "missed")
    return [one.why === "kind" ? "The model couldn't say which device it is." : "Not read: no answer."];
  const { values, look, unit } = one.named;
  return [
    `Read as: ${one.kind}${unit ? `, in ${unit}` : ""}`,
    ...DISPLAY_FIELDS[one.kind].map((field) => {
      const value = values[field];
      return `${field}: ${value === undefined ? "left empty" : `${value}${look.includes(field) ? " ?" : ""}`}`;
    }),
  ];
};

/** What is known of a photo as it is taken. */
type Taking = { whole?: Blob; wide: Promise<Blob | undefined>; stillPixels?: number; tapMs?: number };
/** How a photo's read ended, beside the reading itself: for the measures. */
type Ended = { sharp?: number; kept: boolean };

/**
 * The queue of the try: each cut is read as two cuts (`readGuide`), in turn, and kept on the phone with what
 * was read. `take` says what goes with a cut before it is added; `ended` is told when a cut's files are written.
 */
function guideQueue() {
  const taken = new Map<Blob, Taking>();
  const watchers = new Set<(tight: Blob, ended: Ended) => void>();
  // The phone holds one picture at a time: photos are read in turn.
  let turn: Promise<unknown> = Promise.resolve();
  const read = (tight: Blob): Promise<DisplayRead> => {
    const mine = turn.then(async (): Promise<DisplayRead> => {
      const more = taken.get(tight);
      const wide = await more?.wide;
      const [{ said, read: came }, sharp] = await Promise.all([
        readGuide(ASKER, { ...(wide && { wide }), tight }, KINDS),
        sharpOf(tight),
      ]);
      const kept = await keepPhoto(`g-${Date.now()}`, { whole: more?.whole, wide, tight }, said, {
        stillPixels: more?.stillPixels,
        tapMs: more?.tapMs,
        sharp,
        wideRoom: WIDE_ROOM,
        named: "named" in came ? came.named : null,
      });
      taken.delete(tight);
      for (const watcher of watchers) watcher(tight, { sharp, kept });
      return came;
    });
    turn = mine.catch(() => undefined);
    return mine;
  };
  return {
    queue: displayQueue({ kinds: KINDS, read }),
    take: (tight: Blob, more: Taking) => void taken.set(tight, more),
    ended: (watcher: (tight: Blob, ended: Ended) => void) => {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
  };
}

export function DisplayGuideTry({ onBack }: { onBack: () => void }) {
  const guide = useMemo(() => guideQueue(), []);
  const { queue } = guide;
  const items = useSyncExternalStore(queue.subscribe, queue.items, queue.items);
  const [done, setDone] = useState(false);
  /** Each photo's measures, by its id in the queue. */
  const [measures, setMeasures] = useState<Record<number, Measure>>({});
  /** The last photo's still and tap time, told by the camera just before the photo itself. */
  const took = useRef<{ pixels: number; ms: number } | null>(null);
  const urls = useRef<string[]>([]);
  /** The whole still of the photo being handed over, told by the camera just before the cut. */
  const still = useRef<{ picture: Blob; view: { width: number; height: number }; outline: Box } | null>(null);
  useEffect(
    () =>
      guide.ended((tight, ended) => {
        const id = queue.items().find((one) => one.picture === tight)?.id;
        if (id !== undefined)
          setMeasures((now) => (now[id] ? { ...now, [id]: { ...now[id], ...ended } } : now));
      }),
    [guide, queue],
  );
  useEffect(() => {
    // A reading's seconds: from the photo taken in to its answer, the wait behind earlier photos included.
    const stop = queue.subscribe(() =>
      setMeasures((now) => {
        let next = now;
        for (const one of queue.items()) {
          const known = now[one.id];
          if (known && known.seconds === undefined && one.state !== "reading")
            next = {
              ...next,
              [one.id]: { ...known, seconds: Math.round((performance.now() - known.began) / 100) / 10 },
            };
        }
        return next;
      }),
    );
    const made = urls.current;
    return () => {
      stop();
      // Leaving lets every photo go.
      queue.clear();
      for (const url of made) URL.revokeObjectURL(url);
    };
  }, [queue]);

  if (!done)
    return (
      <DisplayCamera
        onCancel={onBack}
        onDone={items.length ? () => setDone(true) : undefined}
        onTook={(one) => (took.current = one)}
        onStill={(one) => (still.current = one)}
        onPhoto={(picture) => {
          const from = still.current;
          still.current = null;
          guide.take(picture, {
            whole: from?.picture,
            wide: from
              ? cutToOutline(from.picture, from.view, from.outline, WIDE_ROOM).catch(() => undefined)
              : Promise.resolve(undefined),
            stillPixels: took.current?.pixels,
            tapMs: took.current?.ms,
          });
          const id = queue.add(picture);
          const url = URL.createObjectURL(picture);
          urls.current.push(url);
          const { pixels, ms } = took.current ?? {};
          took.current = null;
          setMeasures((now) => ({
            ...now,
            [id]: { url, still: pixels, tapMs: ms, began: performance.now() },
          }));
          void createImageBitmap(picture).then((image) => {
            const cut = `${image.width} × ${image.height}`;
            image.close();
            setMeasures((now) => (now[id] ? { ...now, [id]: { ...now[id], cut } } : now));
          });
        }}
        strip={
          items.length > 0 && (
            <ul className="flex gap-2 overflow-x-auto py-1" data-guide-strip="">
              {items.map((one) => (
                <li key={one.id} className="w-20 shrink-0 text-center text-xs" data-guide-photo={one.state}>
                  <img
                    src={measures[one.id]?.url}
                    alt=""
                    className="bg-base-200 rounded-field h-16 w-20 object-cover"
                  />
                  <span className={one.state === "missed" ? "text-warning-ink font-semibold" : ""}>
                    {short(one)}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      />
    );
  return (
    <main className="bg-base-100 flex h-dvh flex-col gap-3 overflow-y-auto p-6">
      <h1 className="text-xl font-semibold">The photos, and what was read</h1>
      <p className="text-muted text-sm">
        Nothing is saved to a care group. Each photo is kept on this phone, in Label check, for the Mac to
        fetch.
      </p>
      <ul className="space-y-4" data-guide-read="">
        {items.map((one) => {
          const measure = measures[one.id];
          return (
            <li key={one.id} className="flex gap-3" data-guide-photo={one.state}>
              <img
                src={measure?.url}
                alt="The photo, cut to the outline"
                className="h-32 w-28 object-contain"
              />
              <div className="min-w-0 text-sm">
                {linesOf(one).map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <p className="text-muted">
                  {[
                    measure?.seconds !== undefined && `read after ${measure.seconds} s`,
                    measure?.tapMs !== undefined && `tap to photo ${measure.tapMs} ms`,
                    measure?.still && `still ${(measure.still / 1_000_000).toFixed(1)} MP`,
                    measure?.cut && `cut ${measure.cut}`,
                    measure?.sharp !== undefined && `sharpness ${measure.sharp}`,
                    measure?.kept !== undefined && (measure.kept ? "kept on the phone" : "NOT kept"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <Button variant="primary" onClick={() => setDone(false)}>
        More photos
      </Button>
      <Button
        onClick={() => {
          queue.clear();
          setMeasures({});
          setDone(false);
        }}
      >
        Start again
      </Button>
      <Button onClick={onBack}>Back</Button>
    </main>
  );
}
