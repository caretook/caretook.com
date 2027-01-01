import type { ScannedField, ScannedMedication } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { MedicinesKind } from "~/components/medications/useMedicationScanner";
import type { ScanFound } from "~/lib/scan/scanFound";
import type { RecordSession } from "./recordSession";

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { LabelCheck } from "~/components/medications/MedicationLabelCheck";
import { useMedicationScanner } from "~/components/medications/useMedicationScanner";
import { ScanScreen } from "~/components/scan";
import { Button, Message, ToggleField } from "~/components/ui";
import { useLanguage } from "~/lib/i18n/useText";
import { useDrugNames } from "~/lib/medications/drugNames";
import { labelRow } from "~/lib/medications/labelCheck";
import { readAnything } from "~/lib/medications/scanFill";
import { watchLight, watchWeighed } from "~/lib/native/textCapture";
import { countRecordings, saveRecording } from "./recordFiles";
import { recordSession } from "./recordSession";

// The label check's Record mode: Caretook's own scanner and its label's check, with nothing of ours on them, kept
// as they went to run again through the reading at any commit (lib/scan/recording.ts). The one screen that keeps
// what was read, and only in a check build. No medicine is saved, and there is no group: no contacts, no med
// times, no medications (the file says so).

const NONE: never[] = [];
const MODE_SAID = { app: "As the app", free: "Free record" };
const DONE = Promise.resolve({ ok: true } as const);
const NO_WRITES = { allergyTo: () => null, add: () => DONE, update: () => DONE };

/** A screen of the recorder's own: what it says, and its buttons, the one primary last at the bottom right. */
const Page = ({ title, foot, children }: { title: string; foot: ReactNode; children: ReactNode }) => (
  <main className="flex h-dvh flex-col bg-base-100">
    <div className="min-h-0 grow space-y-4 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <h1 className="text-xl font-semibold">{title}</h1>
      {children}
    </div>
    <div className="flex justify-end gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">{foot}</div>
  </main>
);

/** The scanner as the app has it, then the label's check; `onEnd` once either is left. */
function Scan({ session, onEnd }: { session: RecordSession; onEnd: () => void }) {
  const { all, words, loading } = useMedicationScanner(NONE, NONE, true);
  const lists = useDrugNames();
  const [medicines, supplements] = [lists.names.all.length, lists.supplements.names.length];
  const [scanned, setScanned] = useState<ScannedMedication | null>(null);

  // Before any effect of the scanner in it: what it tells of is then told of the lists it was drawn with.
  useLayoutEffect(
    () => session.names({ medicines, supplements }, loading),
    [session, medicines, supplements, loading],
  );
  useEffect(() => watchLight(session.light), [session]);
  useEffect(() => watchWeighed((weighed) => session.note("weighed", weighed)), [session]);
  useEffect(() => {
    const tapped = (event: MouseEvent) => session.tapped(event.target);
    document.addEventListener("click", tapped, true);
    return () => document.removeEventListener("click", tapped, true);
  }, [session]);

  // The app left and come back to, by name: the reading says only that it started over.
  useEffect(() => {
    const seen = () => session.note("app", { shown: document.visibilityState === "visible" });
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [session]);

  const done = (found: ScanFound<MedicinesKind>) => {
    const first = found.readings[0];
    session.note("found", { kind: first?.kind ?? null });
    // As the app: a label with nothing read has no check. A list's check needs a group, so a list ends here.
    if (first?.rows !== "one") return onEnd();
    const label = first.draft as ScannedMedication;
    if (!readAnything(label)) return onEnd();
    session.checks(labelRow(label, NONE).reading.values);
    setScanned(label);
  };
  const left = (how: string) => {
    session.note("left", { how });
    onEnd();
  };
  if (scanned)
    return (
      <LabelCheck
        scanned={scanned}
        current={NONE}
        providers={NONE}
        writes={NO_WRITES}
        onRows={([row]) => row && session.checked(row.values)}
        onSaved={() => left("check added")}
        onMore={() => left("check to form")}
        onCancel={() => left("check cancelled")}
      />
    );
  return (
    <ScanScreen
      readers={all}
      words={words}
      loading={loading}
      onDone={done}
      onCancel={() => left("scan cancelled")}
      onSaw={session.saw}
      endless={session.mode === "free"}
    />
  );
}

/** How many recordings are on the phone, or why they can't be counted. */
type Count = { here: number } | { failed: string };

/** What was read, to mark what is wrong or missing, then Save. */
function Keep({
  session,
  onSaved,
  onDiscard,
}: {
  session: RecordSession;
  onSaved: (count: Count) => void;
  onDiscard: () => void;
}) {
  const { label } = useMedicationScanner(NONE, NONE, true).readers;
  const fields = useMemo(
    () => label.target.fields.filter((field) => !field.quiet).map((field) => field.key as ScannedField),
    [label],
  );
  const [{ reading, coded }] = useState(() => ({ reading: session.reading(), coded: session.coded() }));
  // What the person changed in the check was read wrong, or not at all: they need not say so again.
  const [marks, setMarks] = useState<readonly ScannedField[]>(() => session.corrected());
  const [step, setStep] = useState<"open" | "saving" | "failed">("open");
  const save = async () => {
    setStep("saving");
    try {
      await saveRecording(session.finish(fields, marks));
    } catch {
      return setStep("failed");
    }
    // Saved all the same where the folder can't be counted, and both are said.
    onSaved(
      await countRecordings().then(
        (here) => ({ here }),
        (error: unknown) => ({ failed: error instanceof Error ? error.message : String(error) }),
      ),
    );
  };
  const mark = (key: ScannedField) =>
    setMarks((before) => (before.includes(key) ? before.filter((one) => one !== key) : [...before, key]));
  return (
    <Page
      title="Save this scan?"
      foot={
        <>
          <Button disabled={step === "saving"} onClick={onDiscard}>
            Discard
          </Button>
          <Button variant="primary" busy={step === "saving"} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <p className="font-medium">{MODE_SAID[session.mode]}</p>
      {step === "failed" && <Message tone="error">It could not be saved. Try again.</Message>}
      <p className="text-sm">
        {coded
          ? "A printed label: its code says what is right."
          : "Tap anything that was read wrong, and any empty field the label does have."}
      </p>
      <ul className="flex flex-col gap-1">
        {fields.map((key) => {
          const read = reading.values[key];
          const value = read && (label.words.value?.(key, read) ?? read);
          const marked = marks.includes(key);
          const said = `${label.words.label(key)}: ${value ?? "nothing"}`;
          return (
            <li key={key}>
              {coded ? (
                <p className="px-3 py-1 text-sm">{said}</p>
              ) : (
                <Button block size="sm" pressed={marked} onClick={() => mark(key)}>
                  {said}
                  {marked && (value ? " · WRONG" : " · MISSING")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Page>
  );
}

/** Record mode: a ready screen with the one switch, a scan, its save, and ready again. */
export function Record({
  free,
  onFree,
  onBack,
}: {
  free: boolean;
  onFree: (free: boolean) => void;
  onBack: () => void;
}) {
  const language = useLanguage();
  /** One was just saved. */
  const [saved, setSaved] = useState<Count | null>(null);
  const [scan, setScan] = useState<{ session: RecordSession; ended: boolean } | null>(null);
  const start = () =>
    setScan({
      ended: false,
      session: recordSession({
        mode: free ? "free" : "app",
        header: {
          appCommit: import.meta.env.VITE_SCAN_BUILD,
          userAgent: navigator.userAgent,
          language,
          contacts: "none",
          medTimes: "none",
        },
      }),
    });
  const ready = (just: typeof saved) => {
    setSaved(just);
    setScan(null);
  };
  if (scan && !scan.ended)
    return (
      <Scan
        session={scan.session}
        // With nothing seen there is nothing to keep.
        onEnd={() => (scan.session.begun() ? setScan({ ...scan, ended: true }) : ready(null))}
      />
    );
  if (scan) return <Keep session={scan.session} onSaved={ready} onDiscard={() => ready(null)} />;
  return (
    <Page
      title="Record a scan"
      foot={
        <>
          <Button onClick={onBack}>Back</Button>
          <Button variant="primary" onClick={start}>
            {saved ? "Record another" : "Start"}
          </Button>
        </>
      }
    >
      {saved && <p role="status">Saved.{"here" in saved && ` ${saved.here} on this phone.`}</p>}
      {saved && "failed" in saved && (
        <Message tone="error">Couldn't count the recordings on this phone: {saved.failed}</Message>
      )}
      <ToggleField
        label="Free record"
        help="The target shows. No Done, no All we can read. Cancel ends it."
        checked={free}
        onChange={(event) => onFree(event.target.checked)}
      />
    </Page>
  );
}
