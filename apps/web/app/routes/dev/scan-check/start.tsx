import { type ComponentType, useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { captureAbility } from "~/lib/native/textCapture";
import { ModelTry } from "./modelTryScreen";
import { Record } from "./record";
import { countRecordings, forgetPulled } from "./recordFiles";

/**
 * The label check's first screen: the check of the made-up labels as it is, or Record. Opening it deletes the
 * recordings a pull has fetched. A phone with no camera (a simulator) goes straight to the check, which nobody
 * holds.
 */
export function Start({ Check }: { Check: ComponentType }) {
  const [mode, setMode] = useState<"choose" | "check" | "record" | "model">("choose");
  const [kept, setKept] = useState<{ here: number; cleared: number } | null>(null);

  useEffect(() => {
    void captureAbility().then(({ camera }) => !camera && setMode("check"));
  }, []);
  useEffect(() => {
    if (mode !== "choose") return;
    let live = true;
    void (async () => {
      // A phone that can't keep files has none.
      const cleared = await forgetPulled().catch(() => 0);
      const here = await countRecordings().catch(() => 0);
      if (live) setKept((before) => ({ here, cleared: cleared + (before?.cleared ?? 0) }));
    })();
    return () => {
      live = false;
    };
  }, [mode]);

  if (mode === "check") return <Check />;
  if (mode === "record") return <Record onBack={() => setMode("choose")} />;
  if (mode === "model") return <ModelTry onBack={() => setMode("choose")} />;
  return (
    <main className="flex h-dvh flex-col gap-4 bg-base-100 p-6 text-lg">
      <h1 className="text-xl font-semibold">Label check</h1>
      <p className="text-muted text-sm">Build {import.meta.env.VITE_SCAN_BUILD ?? "unknown"}</p>
      <Button variant="primary" onClick={() => setMode("record")}>
        Record a bottle
      </Button>
      <Button onClick={() => setMode("check")}>Check the made-up labels</Button>
      <Button onClick={() => setMode("model")}>Try the phone's own model</Button>
      {kept && (
        <p role="status" className="text-sm">
          {kept.here} {kept.here === 1 ? "recording" : "recordings"} on this phone.
          {kept.cleared > 0 && ` Cleared ${kept.cleared} that the Mac has.`}
        </p>
      )}
    </main>
  );
}
