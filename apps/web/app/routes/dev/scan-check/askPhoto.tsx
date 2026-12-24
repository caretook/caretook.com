import { useState } from "react";
import { Button } from "~/components/ui";

// A try, in the label check alone and only in the build made against the iOS 27 kit
// (ios/App/App/DisplayModel.swift): take or pick any photo, ask the phone's own model a question about it, and
// see the answer as it came. Nothing is saved or sent anywhere: the photo lives in this screen's memory and is
// gone when the screen closes.

type Answer = { text: string; seconds: number } | { failed: string; seconds?: number };
type AskPlugin = { askPhoto(options: { picture: string; question: string }): Promise<Answer> };

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayModel: AskPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayModel: registerPlugin<AskPlugin>("DisplayModel"),
  })));

/** The longer side the model is handed: a phone's full photo is far more than it needs. */
const SIDE = 1280;

/** The photo as a JPEG no longer than SIDE on a side, as a data URL. */
async function shrunk(file: File): Promise<string> {
  const whole = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, SIDE / Math.max(whole.width, whole.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(whole.width * scale);
  canvas.height = Math.round(whole.height * scale);
  canvas.getContext("2d")?.drawImage(whole, 0, 0, canvas.width, canvas.height);
  whole.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function AskPhoto() {
  const [picture, setPicture] = useState<string | null>(null);
  const [question, setQuestion] = useState("What is on this plate?");
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask() {
    if (!picture || busy) return;
    setBusy(true);
    setSaid("Asking…");
    try {
      const answer = await (
        await load()
      ).DisplayModel.askPhoto({ picture: picture.slice(picture.indexOf(",") + 1), question });
      const took = answer.seconds === undefined ? "" : ` (${answer.seconds.toFixed(1)} s)`;
      setSaid(("text" in answer ? answer.text : `No answer: ${answer.failed}`) + took);
    } catch {
      setSaid("This build can't ask the phone's model (it needs the build made on GitHub).");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 border-b pb-4">
      <h2 className="font-semibold">Ask the phone's model about a photo</h2>
      <label className="flex flex-col gap-1">
        Take or pick a photo
        <input
          type="file"
          accept="image/*"
          className="file-input w-full"
          onChange={(event) => {
            const file = event.target.files?.[0];
            setSaid(null);
            if (file) void shrunk(file).then(setPicture, () => setSaid("That photo couldn't be opened."));
          }}
        />
      </label>
      {picture && <img src={picture} alt="The one you chose" className="w-40 rounded" />}
      <label className="flex flex-col gap-1">
        Your question
        <textarea
          className="textarea w-full"
          rows={2}
          maxLength={500}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </label>
      <Button variant="primary" disabled={!picture || busy || !question.trim()} onClick={() => void ask()}>
        {busy ? "Asking…" : "Ask"}
      </Button>
      {said && (
        <p role="status" className="whitespace-pre-wrap">
          {said}
        </p>
      )}
    </section>
  );
}
