import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayRead } from "~/lib/scan/displayRead";

import { DISPLAY_FIELDS } from "@caretook/data/domain";
import { useEffect, useState } from "react";
import { DisplayCamera } from "~/components/display-scan/DisplayCamera";
import { Button } from "~/components/ui";
import { readDisplay } from "~/lib/scan/displayRead";

// A try, in the label check alone: the app's own camera for a device's screen (the outline, the photo taken
// inside the app and cut to the outline), then the app's own read of that cut. The cut is shown, so a person
// sees what the model was given, with what the rules made of its answers and how long it took. Nothing is
// kept: the photo and the reading are gone when the screen is left.

const KINDS: readonly DisplayKind[] = ["cuff", "oximeter", "thermometer", "scale"];

type Tried = { url: string; pixels?: string; read?: DisplayRead; seconds?: number };

const linesOf = (read: DisplayRead): string[] => {
  if ("failed" in read) return ["Not read: no answer."];
  if (read.kind === null) return ["The model couldn't say which device it is."];
  const { values, look, unit } = read.named;
  return [
    `Read as: ${read.kind}${unit ? `, in ${unit}` : ""}`,
    ...DISPLAY_FIELDS[read.kind].map((field) => {
      const value = values[field];
      return `${field}: ${value === undefined ? "left empty" : `${value}${look.includes(field) ? " ?" : ""}`}`;
    }),
  ];
};

export function DisplayGuideTry({ onBack }: { onBack: () => void }) {
  const [tried, setTried] = useState<Tried | null>(null);
  const [missed, setMissed] = useState(false);
  useEffect(() => () => void (tried && URL.revokeObjectURL(tried.url)), [tried]);

  if (!tried)
    return (
      <DisplayCamera
        kinds={KINDS}
        missed={missed}
        onCancel={onBack}
        onPhoto={(picture, kind) => {
          const url = URL.createObjectURL(picture);
          const started = performance.now();
          setTried({ url });
          void createImageBitmap(picture).then((image) => {
            setTried((now) =>
              now && now.url === url ? { ...now, pixels: `${image.width} × ${image.height}` } : now,
            );
            image.close();
          });
          void readDisplay(picture, { known: kind }).then((read) => {
            const seconds = Math.round((performance.now() - started) / 100) / 10;
            setTried((now) => (now && now.url === url ? { ...now, read, seconds } : now));
          });
        }}
      />
    );
  const { read } = tried;
  const nothing =
    !!read && ("failed" in read || read.kind === null || Object.keys(read.named.values).length === 0);
  return (
    <main className="bg-base-100 flex h-dvh flex-col gap-3 overflow-y-auto p-6">
      <h1 className="text-xl font-semibold">The camera guide</h1>
      <img src={tried.url} alt="The photo, cut to the outline" className="max-h-[45dvh] object-contain" />
      {tried.pixels && <p className="text-muted text-sm">The cut: {tried.pixels} pixels.</p>}
      {read ? (
        <ul data-guide-read="">
          {linesOf(read).map((line) => (
            <li key={line}>{line}</li>
          ))}
          <li className="text-muted text-sm">{tried.seconds} s</li>
        </ul>
      ) : (
        <p role="status">Reading the numbers…</p>
      )}
      <Button
        variant="primary"
        disabled={!read}
        onClick={() => {
          setMissed(nothing);
          setTried(null);
        }}
      >
        Another photo
      </Button>
      <Button onClick={onBack}>Back</Button>
    </main>
  );
}
