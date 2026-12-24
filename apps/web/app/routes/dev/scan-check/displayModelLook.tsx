import { useRef, useState } from "react";
import { Button } from "~/components/ui";
import { PHOTOS_FOLDER } from "./displayTryNames";

// A first look, in the label check alone and only in the build made against the iOS 27 kit
// (ios/App/App/DisplayModel.swift): hands a kept display photo, as cut, to the phone's own model with a plain
// ask, and shows the model's answer as it came beside the photo. Does it read anything at all? Nothing is kept,
// counted or logged: the answer is on this screen and gone when it closes.

type KeptOnPhone = { id: string; device: string; picture: string };
type Answer = { text: string; seconds: number } | { failed: string; seconds?: number };
type DisplayModelPlugin = {
  kept(options: {
    folder: string;
  }): Promise<{ photos: KeptOnPhone[]; model: boolean; system: string } | { failed: string }>;
  ask(options: { folder: string; id: string }): Promise<Answer>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayModel: DisplayModelPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayModel: registerPlugin<DisplayModelPlugin>("DisplayModel"),
  })));

export function DisplayModelLook() {
  const [photos, setPhotos] = useState<KeptOnPhone[] | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, Answer | "asking">>({});
  const busy = useRef(false);

  async function open() {
    try {
      const found = await (await load()).DisplayModel.kept({ folder: PHOTOS_FOLDER });
      if ("failed" in found) return setSaid(`Couldn't list the kept photos (${found.failed}).`);
      setPhotos(found.photos);
      setSaid(
        `iOS ${found.system}; the phone's model is ${found.model ? "ready" : "NOT ready"}; ${found.photos.length} kept.`,
      );
    } catch {
      setSaid("This build has no picture reading by the phone's model (it needs the build made on GitHub).");
    }
  }

  async function ask(ids: string[]) {
    if (busy.current) return;
    busy.current = true;
    try {
      for (const id of ids) {
        setAnswers((before) => ({ ...before, [id]: "asking" }));
        let answer: Answer;
        try {
          answer = await (await load()).DisplayModel.ask({ folder: PHOTOS_FOLDER, id });
        } catch {
          answer = { failed: "no answer from the plugin" };
        }
        setAnswers((before) => ({ ...before, [id]: answer }));
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <section className="flex flex-col gap-3 border-t pt-4">
      <h2 className="font-semibold">The phone's own model, reading a kept photo</h2>
      {said && <p role="status">{said}</p>}
      {!photos && <Button onClick={() => void open()}>Show the kept photos</Button>}
      {photos && photos.length > 1 && (
        <Button variant="primary" onClick={() => void ask(photos.map(({ id }) => id))}>
          Ask about all {photos.length}
        </Button>
      )}
      {photos?.map(({ id, device, picture }) => {
        const answer = answers[id];
        return (
          <div key={id} className="flex flex-col gap-2 border-t pt-3">
            <img src={picture} alt={`The kept ${device}`} className="w-40 rounded" />
            <Button onClick={() => void ask([id])}>Ask about this {device}</Button>
            {answer === "asking" && <p>Asking…</p>}
            {answer && answer !== "asking" && (
              <p className="whitespace-pre-wrap">
                {"text" in answer ? answer.text : `No answer: ${answer.failed}`}
                {answer.seconds !== undefined && ` (${answer.seconds.toFixed(1)} s)`}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
