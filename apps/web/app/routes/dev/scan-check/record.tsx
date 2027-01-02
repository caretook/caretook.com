import type { ScannedMedication, ScannedNutrition } from "@caretook/data/domain";
import type { ReactNode } from "react";
import type { ScanFound } from "~/lib/scan/scanFound";
import type { FoodField } from "~/lib/timeline/nutritionCheck";
import type { RecordSession } from "./recordSession";

import { nutritionText, scan as scanText } from "@caretook/data/i18n";
import { DEFAULT_UNITS } from "@caretook/data/schema";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { FoodCheck } from "~/components/entry/NutritionLabelCheck";
import { LabelCheck } from "~/components/medications/MedicationLabelCheck";
import { useMedicationReaders } from "~/components/medications/useMedicationReaders";
import { ScanScreen } from "~/components/scan";
import { Button, Message, ToggleField } from "~/components/ui";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useDrugNames, useDrugNamesLoading } from "~/lib/medications/drugNames";
import { labelRow } from "~/lib/medications/labelCheck";
import { readAnything } from "~/lib/medications/scanFill";
import { watchLight, watchWeighed } from "~/lib/native/textCapture";
import { jotGuide, jotReaders, jotWords } from "~/lib/scan/jotReaders";
import { foodRow, NUTRIENT_KEYS } from "~/lib/timeline/nutritionCheck";
import { nutritionReader } from "~/lib/timeline/nutritionReader";
import { useFoodList } from "~/lib/timeline/useFoodList";
import { countRecordings, saveRecording } from "./recordFiles";
import { recordSession } from "./recordSession";

// The label check's Record mode: the scanner as Jot has it, with the check of the medicine or food it found and
// nothing of ours on them, kept as they went to run again through the reading at any commit (lib/scan/recording.ts).
// The one screen that keeps what was read and its photos, and only in a check build. Nothing is logged or saved as a
// medicine, and there is no group: no contacts, no med times, no medications, no foods of its own (the file says
// so). Nor what needs a group or a second scan: a device's reading, "Done, scan another", a panel photographed
// again, and the checks of a list, contacts, labs and papers, which end at Done. And a photo taken before a label is in
// hand, which Jot makes a row of its own, the scanner reads here itself.

const NONE: never[] = [];
const MODE_SAID = { app: "As the app", free: "Free record" };
const DONE = Promise.resolve({ ok: true } as const);
const NO_TITLES = { food: NONE, drink: NONE };
// Every kind Jot can read, let out yet or not: this build counts as production, where the others are off.
const KINDS = { papers: true, labelScan: true, labScan: true, foodScan: true };
const GUIDE = jotGuide(KINDS).filter((kind) => kind !== "device");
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

/** What a scan found that the app has a check for without a group. */
type Checking = { pictures: ScanFound["pictures"]; front: ScanFound["front"] } & (
  { label: ScannedMedication } | { food: ScannedNutrition }
);

/** The scanner as Jot has it, then the check of what it found; `onEnd` once either is left. */
function Scan({ session, onEnd }: { session: RecordSession; onEnd: () => void }) {
  const t = useText(scanText);
  const readers = useMedicationReaders(NONE, NONE);
  const loading = useDrugNamesLoading();
  const foods = useFoodList();
  const all = useMemo(() => jotReaders(readers, nutritionReader(foods), KINDS), [readers, foods]);
  const lists = useDrugNames();
  const [medicines, supplements] = [lists.names.all.length, lists.supplements.names.length];
  const [checking, setChecking] = useState<Checking | null>(null);

  // Before any effect of the scanner in it: what it tells of is then told of the lists it was drawn with.
  useLayoutEffect(
    () => session.names({ medicines, supplements }, loading, foods.length),
    [session, medicines, supplements, loading, foods.length],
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

  const done = (found: ScanFound) => {
    const first = found.readings[0];
    session.note("found", { kind: first?.kind ?? null });
    const { pictures, front } = found;
    if (first?.kind === "nutritionLabel" && first.rows === "one") {
      const food = first.draft as ScannedNutrition;
      const { values, unsure } = foodRow(food, new Date()).reading;
      session.checks("nutritionLabel", values, unsure);
      return setChecking({ food, pictures, front });
    }
    // As the app: a label with nothing read has no check. Every other kind's check needs a group, so it ends here.
    if (first?.kind !== "medicationLabel" || first.rows !== "one") return onEnd();
    const label = first.draft as ScannedMedication;
    if (!readAnything(label)) return onEnd();
    const { values, unsure } = labelRow(label, NONE).reading;
    session.checks("medicationLabel", values, unsure);
    setChecking({ label, pictures, front });
  };
  const left = (how: string) => {
    session.note("left", { how });
    onEnd();
  };
  const checked = ([row]: readonly { values: Partial<Record<string, string>> }[]) =>
    row && session.checked(row.values);
  if (checking && "food" in checking)
    return (
      <FoodCheck
        scanned={checking.food}
        pictures={checking.pictures}
        front={checking.front}
        titles={NO_TITLES}
        units={DEFAULT_UNITS}
        save={() => DONE}
        onRows={checked}
        onSaved={() => left("check added")}
        onCancel={() => left("check cancelled")}
      />
    );
  if (checking)
    return (
      <LabelCheck
        scanned={checking.label}
        pictures={checking.pictures}
        current={NONE}
        providers={NONE}
        writes={NO_WRITES}
        onRows={checked}
        onSaved={() => left("check added")}
        onMore={() => left("check to form")}
        onCancel={() => left("check cancelled")}
      />
    );
  return (
    <ScanScreen
      readers={all}
      takesWords
      pastes={false}
      words={jotWords(t, true)}
      loading={loading}
      guide={GUIDE}
      onDone={done}
      onCancel={() => left("scan cancelled")}
      onSaw={session.saw}
      endless={session.mode === "free"}
    />
  );
}

/** How many recordings are on the phone, or why they can't be counted. */
type Count = { here: number } | { failed: string };

/** The fields of what was scanned, as the app names them and says their values. */
function useFields(session: RecordSession) {
  const { label } = useMedicationReaders(NONE, NONE);
  const t = useText(scanText);
  const named = useText(nutritionText);
  return useMemo((): { key: string; name: string; say?: (value: string) => string }[] => {
    if (session.of() === "medicationLabel")
      return label.target.fields
        .filter((field) => !field.quiet)
        .map(({ key }) => ({
          key,
          name: label.words.label(key),
          say: (value) => label.words.value?.(key, value) ?? value,
        }));
    const food: Partial<Record<FoodField, string>> = {
      name: t("food.name"),
      serving: named("serving"),
      calories: t("food.calories"),
      volume: t("food.volume"),
    };
    return [
      ...Object.entries(food).map(([key, name]) => ({ key, name })),
      ...NUTRIENT_KEYS.map((key) => ({ key, name: named(`nutrient.${key}`) })),
    ];
  }, [session, label, t, named]);
}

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
  const fields = useFields(session);
  const [{ reading, coded }] = useState(() => ({
    reading: session.reading().values,
    coded: session.coded(),
  }));
  const photos = session.photos().length;
  // What the person changed in the check was read wrong, or not at all: they need not say so again.
  const [marks, setMarks] = useState<readonly string[]>(() => session.corrected());
  const [step, setStep] = useState<"open" | "saving" | "failed">("open");
  const save = async () => {
    setStep("saving");
    try {
      await saveRecording(
        session.finish(
          fields.map(({ key }) => key),
          marks,
        ),
        session.photos(),
      );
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
  const mark = (key: string) =>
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
      <p className="font-medium">
        {MODE_SAID[session.mode]}
        {photos > 0 && ` · ${photos} ${photos === 1 ? "photo" : "photos"}`}
      </p>
      {step === "failed" && <Message tone="error">It could not be saved. Try again.</Message>}
      <p className="text-sm">
        {coded
          ? "A printed label: its code says what is right."
          : "Tap anything that was read wrong, and any empty field the package does have."}
      </p>
      <ul className="flex flex-col gap-1">
        {fields.map(({ key, name, say = (value) => value }) => {
          const read = reading[key];
          const value = read && say(read);
          const marked = marks.includes(key);
          const said = `${name}: ${value ?? "nothing"}`;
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
          ownFoods: "none",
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
