import type { Ask, Answer, Tally, Wording } from "./modelTry";

import { useRef, useState } from "react";
import { Button } from "~/components/ui";
import { MODEL_CASES } from "./modelCases.fixture";
import { askModel, pickerAbility } from "./modelPicker";
import { emptyTally, instruction, judge, passes, request, tallied, tallyLine, WORDINGS } from "./modelTry";

/** What a run leaves for the Mac to fetch (scripts/scan-check/pullModelTry.mjs): counts and fixed words only. */
export type ModelTryResult = {
  kind: "caretook-model-try";
  build: string;
  system: string;
  model: boolean;
  done: boolean;
  tallies: Record<string, Tally>;
  /** Each question's outcome by its id, a wording each: right, wrong, or why it wasn't answered. */
  outcomes: Record<Wording, Record<string, string>>;
};

export const RESULT_FOLDER = "model-try";
export const RESULT_FILE = "result.json";

async function keep(result: ModelTryResult) {
  const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
  await Filesystem.writeFile({
    path: `${RESULT_FOLDER}/${RESULT_FILE}`,
    data: JSON.stringify(result),
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

type Asker = (ask: Ask, wording: Wording) => Promise<{ answer: Answer; ms: number }>;
const onPhone: Asker = (ask, wording) => askModel(ask.job, instruction(wording), request(ask, wording));

/** Every question in every wording, one after another, each in a session of its own. */
export async function runTry(
  ability: { model: boolean; system: string },
  asker: Asker = onPhone,
  onStep: (result: ModelTryResult, asked: number) => void = () => {},
  cases: readonly Ask[] = MODEL_CASES,
): Promise<ModelTryResult> {
  const result: ModelTryResult = {
    kind: "caretook-model-try",
    build: import.meta.env.VITE_SCAN_BUILD ?? "unknown",
    ...ability,
    done: false,
    tallies: {},
    outcomes: { plain: {}, clerical: {}, example: {} },
  };
  let asked = 0;
  for (const wording of WORDINGS)
    for (const ask of cases) {
      const { answer, ms } = await asker(ask, wording);
      const key = `${wording} ${ask.job}`;
      result.tallies[key] = tallied(result.tallies[key] ?? emptyTally(), ask, answer, ms);
      result.outcomes[wording][ask.id] = "failed" in answer ? answer.failed : judge(ask, answer);
      onStep(result, (asked += 1));
    }
  result.done = true;
  return result;
}

/** A measure, one tap: the phone's own model asked to pick among made-up rows, and the counts kept. */
export function ModelTry({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState<"idle" | "running" | "done" | "none">("idle");
  const [asked, setAsked] = useState(0);
  const [lines, setLines] = useState<string[]>([]);
  const running = useRef(false);
  const total = MODEL_CASES.length * WORDINGS.length;

  const show = (result: ModelTryResult) =>
    setLines(
      Object.entries(result.tallies).map(
        ([key, tally]) => `${tallyLine(key, tally)}${result.done && passes(tally) ? " · passes" : ""}`,
      ),
    );

  async function run() {
    if (running.current) return;
    running.current = true;
    const ability = await pickerAbility();
    if (!ability.model) {
      await keep(await runTry(ability, undefined, undefined, [])).catch(() => {});
      setState("none");
      running.current = false;
      return;
    }
    setState("running");
    // The screen stays on for the minutes this takes, where the phone lets a page ask.
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    const result = await runTry(ability, undefined, (soFar, count) => {
      setAsked(count);
      if (count % 6 === 0) show(soFar);
    });
    await keep(result).catch(() => {});
    await awake?.release().catch(() => {});
    show(result);
    setState("done");
    running.current = false;
  }

  return (
    <main className="flex h-dvh flex-col gap-4 overflow-y-auto bg-base-100 p-6">
      <h1 className="text-xl font-semibold">The phone's own model</h1>
      <p className="text-sm">
        {total} questions about made-up labels. The model only picks a row or a letter; nothing leaves the
        phone. It takes some minutes: leave the phone on this screen.
      </p>
      {state === "idle" && (
        <Button variant="primary" onClick={() => void run()}>
          Start
        </Button>
      )}
      {state === "none" && <p role="status">This phone has no model to ask.</p>}
      {state !== "idle" && state !== "none" && (
        <p role="status" className="font-semibold">
          {state === "done"
            ? `Done: ${asked} of ${total}. The Mac can fetch the counts.`
            : `${asked} of ${total}`}
        </p>
      )}
      <ul className="flex flex-col gap-2 text-sm">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {state !== "running" && <Button onClick={onBack}>Back</Button>}
    </main>
  );
}
