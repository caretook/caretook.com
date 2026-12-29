import { type ComponentType, useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { captureAbility } from "~/lib/native/textCapture";
import { DisplayGuideTry } from "./displayGuideTry";
import { makeSetFolders } from "./displaySetRead";
import { DisplayTry } from "./displayTryScreen";
import { ModelTry } from "./modelTryScreen";
import { Record } from "./record";
import { countRecordings, forgetPulled } from "./recordFiles";

/**
 * The label check's first screen: the check of the made-up labels as it is, or Record. Opening it deletes the
 * recordings a pull has fetched. A phone with no camera (a simulator) goes straight to the check, which nobody
 * holds.
 */
export function Start({ Check }: { Check: ComponentType }) {
  const [mode, setMode] = useState<"choose" | "check" | "record" | "model" | "display" | "guide">("choose");
  const [kept, setKept] = useState<{ here: number; cleared: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // Kept here, so that it stays as set until the app is closed.
  const [free, setFree] = useState(false);

  useEffect(() => {
    void captureAbility().then(({ camera }) => !camera && setMode("check"));
  }, []);
  // The picture sets' folders, made when the app opens, whatever is tapped after: the Mac sends to them before
  // any tap, and only into a folder the app made.
  const [unmade, setUnmade] = useState<string | null>(null);
  useEffect(() => void makeSetFolders().then(setUnmade), []);
  useEffect(() => {
    if (mode !== "choose") return;
    let live = true;
    void (async () => {
      // A failure is shown, never read as "none": recordings may still be on the phone.
      try {
        const cleared = await forgetPulled();
        const here = await countRecordings();
        if (!live) return;
        setFailed(null);
        setKept((before) => ({ here, cleared: cleared + (before?.cleared ?? 0) }));
      } catch (error) {
        if (live) setFailed(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      live = false;
    };
  }, [mode]);

  if (mode === "check") return <Check />;
  if (mode === "record") return <Record free={free} onFree={setFree} onBack={() => setMode("choose")} />;
  if (mode === "model") return <ModelTry onBack={() => setMode("choose")} />;
  if (mode === "display") return <DisplayTry onBack={() => setMode("choose")} />;
  if (mode === "guide") return <DisplayGuideTry onBack={() => setMode("choose")} />;
  return (
    <main className="flex h-dvh flex-col gap-4 bg-base-100 p-6 text-lg">
      <h1 className="text-xl font-semibold">Label check</h1>
      <p className="text-muted text-sm">Build {import.meta.env.VITE_SCAN_BUILD ?? "unknown"}</p>
      {unmade && <p role="status">{unmade}</p>}
      <Button variant="primary" onClick={() => setMode("record")}>
        Record a bottle
      </Button>
      <Button onClick={() => setMode("display")}>Try a device's display</Button>
      <Button onClick={() => setMode("guide")}>Try the camera guide</Button>
      <Button onClick={() => setMode("check")}>Check the made-up labels</Button>
      <Button onClick={() => setMode("model")}>Try the phone's own model</Button>
      {failed && (
        <p role="alert" className="text-sm text-error">
          Couldn't read or clear this phone's recordings, so some may still be here: {failed}
        </p>
      )}
      {kept && !failed && (
        <p role="status" className="text-sm">
          {kept.here} {kept.here === 1 ? "recording" : "recordings"} on this phone.
          {kept.cleared > 0 && ` Cleared ${kept.cleared} that the Mac has.`}
        </p>
      )}
    </main>
  );
}
