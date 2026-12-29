import type { ScannedField, ScannedMedication } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { MedicinesKind } from "~/components/medications/useMedicationScanner";
import type { ScanFound } from "~/lib/scan/scanFound";
import type { RecordSession } from "./recordSession";

import { useEffect, useMemo, useState } from "react";
import { LabelCheck } from "~/components/medications/MedicationLabelCheck";
import { useMedicationScanner } from "~/components/medications/useMedicationScanner";
import { ScanScreen } from "~/components/scan";
import { Button, Message, ToggleField } from "~/components/ui";
import { useDrugNames } from "~/lib/medications/drugNames";
import { labelRow } from "~/lib/medications/labelCheck";
import { readAnything } from "~/lib/medications/scanFill";
import { watchLight } from "~/lib/native/textCapture";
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
  const { all, words, loading } = useMedicationScanner(NONE, NONE);
  const names = useDrugNames().names.all.length;
  const [scanned, setScanned] = useState<ScannedMedication | null>(null);

  useEffect(() => session.note("names", { size: names, loading }), [session, names, loading]);
  useEffect(() => watchLight((on) => session.note("lit", { on })), [session]);
  useEffect(() => {
    const tapped = (event: MouseEvent) => session.tapped(event.target);
    document.addEventListener("click", tapped, true);
    return () => document.removeEventListener("click", tapped, true);
  }, [session]);

  const done = (found: ScanFound<MedicinesKind>) => {
    const first = found.readings[0];
    session.done({ found: first?.kind ?? null, ...(found.still && { still: true }) });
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

/** What was read, to mark what is wrong or missing, then Save. */
function Keep({
  session,
  onSaved,
  onDiscard,
}: {
  session: RecordSession;
  onSaved: (count: number | null) => void;
  onDiscard: () => void;
}) {
  const { label } = useMedicationScanner(NONE, NONE).readers;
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
    // Saved all the same where the folder can't be counted: the label check's first screen says why it can't.
    onSaved(await countRecordings().catch(() => null));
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
  /** One was just saved, and how many are on the phone where that is known. */
  const [saved, setSaved] = useState<{ count: number | null } | null>(null);
  const [scan, setScan] = useState<{ session: RecordSession; ended: boolean } | null>(null);
  const start = () =>
    setScan({
      ended: false,
      session: recordSession({
        mode: free ? "free" : "app",
        header: {
          appCommit: import.meta.env.VITE_SCAN_BUILD,
          userAgent: navigator.userAgent,
          language: document.documentElement.lang,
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
  if (scan)
    return (
      <Keep session={scan.session} onSaved={(count) => ready({ count })} onDiscard={() => ready(null)} />
    );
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
      {saved && <p role="status">Saved.{saved.count !== null && ` ${saved.count} on this phone.`}</p>}
      <ToggleField
        label="Free record"
        help="The target shows. No Done, no All we can read. Cancel ends it."
        checked={free}
        onChange={(event) => onFree(event.target.checked)}
      />
    </Page>
  );
}
