import type { DisplayKind } from "@caretook/data/domain";
import type { QueuedDisplay } from "~/lib/scan/displayQueue";

import { DISPLAY_FIELDS } from "@caretook/data/domain";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DisplayCamera } from "~/components/display-scan/DisplayCamera";
import { Button } from "~/components/ui";
import { displayQueue } from "~/lib/scan/displayQueue";

// A try, in the label check alone: the camera for devices' screens that STAYS OPEN. One small outline for every
// device, the phone held back; each tap takes a photo inside the app, says "Got it" at once and frees the outline
// for the next device, while the photos are read behind it, one after another, by the app's own reader (the
// phone's model names each device). A strip shows each photo with how far it has come. Done shows them all, each
// beside what was read, with what the try measures: the still's size, the time from the tap to the photo in
// hand, and each reading's seconds. Nothing is kept or saved: the photos and readings go when the screen is left.

const KINDS: readonly DisplayKind[] = ["cuff", "oximeter", "thermometer", "scale"];

/** What the try knows of a photo beside the queue's own: for the measures. */
type Measure = { url: string; cut?: string; still?: number; tapMs?: number; began: number; seconds?: number };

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

export function DisplayGuideTry({ onBack }: { onBack: () => void }) {
  const queue = useMemo(() => displayQueue({ kinds: KINDS }), []);
  const items = useSyncExternalStore(queue.subscribe, queue.items, queue.items);
  const [done, setDone] = useState(false);
  /** Each photo's measures, by its id in the queue. */
  const [measures, setMeasures] = useState<Record<number, Measure>>({});
  /** The last photo's still and tap time, told by the camera just before the photo itself. */
  const took = useRef<{ pixels: number; ms: number } | null>(null);
  const urls = useRef<string[]>([]);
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
        far
        kinds={KINDS}
        onCancel={onBack}
        onDone={items.length ? () => setDone(true) : undefined}
        onTook={(one) => (took.current = one)}
        onPhoto={(picture) => {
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
      <p className="text-muted text-sm">Nothing is saved. The photos go when you leave.</p>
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
