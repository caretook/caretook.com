import type { ScanText } from "@caretook/data/domain";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ReaderNotice, readerNoticeDue } from "~/components/scan";
import { Button } from "~/components/ui";
import { nativePlatform, saveFile } from "~/lib/native/platform";
import { captureAbility } from "~/lib/native/textCapture";
import { errorKind } from "~/lib/scan/errorKind";
import { READ_EVERY_MS } from "~/lib/scan/liveReading";
import { useCapture } from "~/lib/scan/useCapture";
import {
  fieldCounts,
  LABEL_COUNT,
  liveScorer,
  scoreModels,
  scoreStills,
  withoutText,
  wordsFound,
} from "./scanCheck";
import { LIVE_SET } from "./displaySetNames";
import { Start } from "./start";

// The scan's own check, in a check build only (scripts/build/native.mjs
// --label-check): point the phone at the made-up labels on a screen
// (scripts/scan-check/makeLabels.mjs) and it scores itself. It asks the person
// nothing, and keeps and shows numbers only.

/** The rough reading is measured only when asked for: it found no more words in December 2026, and doubles the wait. */
const TRY_FAST: boolean = false;
/** The longest the phone waits for every label to come round, each way of reading. */
const LIVE_LIMIT_MS = 150_000;

type Scores = ReturnType<ReturnType<typeof liveScorer>["finish"]>;
type Live = { startedMs: number | null; firstTextMs: number | null; scores: Scores };
type Step = "ready" | "accurate" | "fast" | "files" | "done" | { failed: string };

const shortLine = (
  name: string,
  scores: Parameters<typeof wordsFound>[0] & Parameters<typeof fieldCounts>[0],
) => {
  const { right, wrong, empty } = fieldCounts(scores);
  return `${name}: ${wordsFound(scores)}% of words; fields ${right} right, ${wrong} wrong, ${empty} empty`;
};

type LivePlugin = {
  take(options: {
    folder: string;
    id: string;
  }): Promise<{ ok: true; width: number; height: number; bytes: number } | { failed: string }>;
};
/** One still from the live view, kept on the phone: what it says is the photo's size, or why there is none. */
async function takeLive(): Promise<string> {
  try {
    const { registerPlugin } = await import("@capacitor/core");
    const said = await registerPlugin<LivePlugin>("LivePhoto").take({
      folder: LIVE_SET.phone,
      id: `live-${Date.now()}`,
    });
    return "failed" in said
      ? `No photo from the live view (${said.failed}).`
      : `Photo from the live view: ${said.width} × ${said.height} pixels, ${Math.round(said.bytes / 1024)} KB, kept for the Mac.`;
  } catch (error) {
    // The cause is said, never only that it failed: a build without the plugin and a camera that threw differ.
    console.warn("No photo from the live view", errorKind(error));
    return `This build can't take a photo from the live view (${errorKind(error)}).`;
  }
}

function Check() {
  const [still, setStill] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("ready");
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const [seen, setSeen] = useState(0);
  const [report, setReport] = useState<string | null>(null);
  const [short, setShort] = useState<string[]>([]);
  const live = useRef<Partial<Record<"accurate" | "fast", Live>>>({});
  const scorer = useRef(liveScorer());
  const times = useRef({ start: 0, started: null as number | null, text: null as number | null });
  const pointing = step === "accurate" || step === "fast";

  const { windowRef, state } = useCapture({
    on: pointing,
    fast: step === "fast",
    onText: (text: ScanText) => {
      const at = performance.now();
      if (text.lines.length) times.current.text ??= Math.round(at - times.current.start);
      scorer.current.see(text, at);
      setSeen(scorer.current.done());
    },
    onEnded: (why) => setStep({ failed: why }),
  });
  useEffect(() => {
    if (state === "running") times.current.started ??= Math.round(performance.now() - times.current.start);
  }, [state]);

  const begin = (next: "accurate" | "fast") => {
    scorer.current = liveScorer();
    times.current = { start: performance.now(), started: null, text: null };
    setSeen(0);
    setStep(next);
  };
  const finishLive = async (mode: "accurate" | "fast") => {
    const ability = await captureAbility();
    live.current[mode] = {
      startedMs: times.current.started,
      firstTextMs: times.current.text,
      scores: scorer.current.finish(performance.now()),
    };
    if (TRY_FAST && mode === "accurate" && ability.camera) return begin("fast");
    setStep("files");
    const { accurate, fast } = live.current;
    const files: Record<string, Awaited<ReturnType<typeof scoreStills>>> = {
      accurate: await scoreStills(false),
    };
    if (TRY_FAST) files.fast = await scoreStills(true);
    let asked = 0;
    const model = ability.model
      ? await scoreModels(accurate?.scores ?? [], () => setSeen(++asked))
      : "none on this phone";
    const summary = (one: Live | undefined) =>
      one && {
        startedMs: one.startedMs,
        firstTextMs: one.firstTextMs,
        labels: one.scores.length,
        wordsFoundPercent: wordsFound(one.scores),
        fields: fieldCounts(one.scores),
        each: withoutText(one.scores),
      };
    const text = JSON.stringify(
      {
        platform: nativePlatform(),
        live: { accurate: summary(accurate), fast: summary(fast) },
        files,
        model,
      },
      null,
      1,
    );
    setReport(text);
    setShort([
      ...(["accurate", "fast"] as const).flatMap((mode) => {
        const scores = live.current[mode]?.scores;
        return scores ? [shortLine(`live ${mode}`, scores)] : [];
      }),
      ...Object.entries(files).flatMap(([mode, reads]) =>
        Object.entries(reads).map(([name, one]) =>
          "failed" in one ? `${name} ${mode}: failed` : shortLine(`${name} ${mode}`, [one]),
        ),
      ),
    ]);
    setStep("done");
    // Kept in the check app's own cache too, for a cable to fetch: numbers, no text.
    const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
    await Filesystem.writeFile({
      path: "scan-check.json",
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
  };

  useEffect(() => {
    if (state !== "running") return;
    const timer = setInterval(() => scorer.current.read(performance.now()), READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);

  // A simulator starts by itself: nobody holds it.
  const beginAlone = useEffectEvent(() => !noticeDue && begin("accurate"));
  useEffect(() => {
    void captureAbility().then(({ camera }) => !camera && beginAlone());
  }, []);

  // Every label has been seen, or it has waited long enough.
  // A simulator has no camera: its files are scored alone.
  const noCamera = typeof state === "object" && state.failed === "unsupported";
  const complete = pointing && (seen >= LABEL_COUNT || noCamera);
  useEffect(() => {
    if (!pointing) return;
    const timer = setTimeout(() => void finishLive(step), complete ? 0 : LIVE_LIMIT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one timer a step; its refs are read when it fires
  }, [step, complete]);

  const failed =
    typeof step === "object" ? step.failed : typeof state === "object" && !noCamera ? state.failed : null;
  if (noticeDue)
    return (
      <main className="h-dvh">
        <ReaderNotice titleId="notice" onStart={() => setNoticeDue(false)} />
      </main>
    );
  return (
    <main className="flex h-dvh flex-col">
      <div ref={windowRef} className="h-1/2 shrink-0" />
      <div className="flex grow flex-col gap-4 overflow-y-auto bg-base-100 p-6 text-lg">
        <h1 className="text-xl font-semibold">Label check</h1>
        <p className="text-muted text-sm">Build {import.meta.env.VITE_SCAN_BUILD ?? "unknown"}</p>
        {failed ? (
          <p>It stopped: {failed}. Close the app, open it and try again.</p>
        ) : step === "ready" ? (
          <>
            <p>
              Point the phone at the labels on the screen, so one fills the top half. Hold it there until this
              says Done.
            </p>
            <Button variant="primary" onClick={() => begin("accurate")}>
              Start
            </Button>
          </>
        ) : pointing ? (
          <>
            <p role="status">
              Keep pointing: {Math.min(seen, LABEL_COUNT)} of {LABEL_COUNT} labels.
            </p>
            {/* A test of a photo taken inside the app (B-3803): its size is said, the photo kept for the Mac. */}
            <Button onClick={() => void takeLive().then(setStill)}>{LIVE_SET.button}</Button>
            {still && <p role="status">{still}</p>}
          </>
        ) : step === "files" ? (
          <p role="status">You can put the phone down. Scoring…</p>
        ) : (
          <>
            <p role="status">Done. Thank you!</p>
            {/* A release build's files can't be fetched by cable: a picture of this will do. */}
            <ul className="text-sm">
              {short.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <Button
              variant="primary"
              onClick={() =>
                void saveFile("scan-check.json", new Blob([report ?? ""], { type: "application/json" }))
              }
            >
              Share the numbers
            </Button>
          </>
        )}
      </div>
    </main>
  );
}

/** The check above, or Record mode (record.tsx): chosen on the first screen. */
export default function ScanCheck() {
  return <Start Check={Check} />;
}
