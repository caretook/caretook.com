import type { RefObject } from "react";
import type { MedicationSchedule, MedicationType, NewMedicationDraft } from "@caretook/data/schema";
import type { ActionResult, CreateResult, FieldIssue, SavedBeside } from "~/lib/core/api";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";
import type { LocalMedication, MedicationNameRow } from "~/lib/medications/medications.sync";
import type { MedicationSheetPart } from "~/lib/medications/medicationSheets";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { ScannedMedication } from "@caretook/data/domain";
import type { ScanFill } from "~/lib/medications/scanFill";

import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFetcher, useLocation, useNavigate } from "react-router";
import { labelWords, medications, scan as scanText, setup as setupText } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_FORMS, MEDICATION_LIMITS, scheduleText } from "@caretook/data/schema";
import { NameField } from "~/components/medications";
import { OrTypeOne } from "~/components/install";
import { DoubtMark, ScanButton, ScannedMark } from "~/components/scan";
import {
  Button,
  ChoiceGroup,
  Field,
  FormFooter,
  FormTabs,
  Message,
  MoreFields,
  Notice,
  revealField,
  unfinishedDay,
} from "~/components/ui";
import { HeldTags } from "~/components/tags";
import { DayField } from "~/components/ui/date";
import { FIELD_HELP, FIELD_LABEL } from "~/components/ui/styles";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useQuickEntryOpen } from "~/lib/assistant/quickEntryOpen";
import { scansNow } from "~/lib/scan/waitingScans";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { CONDITION_IDS_PATH } from "~/lib/profiles/medicationConditions.sync";
import { ConditionsField } from "./ConditionsField";
import { DirectionsNote } from "./DirectionsNote";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { FIELD, isFieldIssue, issueFor, postedSchedule } from "~/lib/medications/medicationFormData";
import { useDrugNames } from "~/lib/medications/drugNames";
import { draftNames, draftOf, filledFrom, sameDraft } from "~/lib/medications/ingredientDraft";
import { fillFromScan, followDirections, readAnything } from "~/lib/medications/scanFill";
import { openedFromApp } from "~/lib/medications/medicationSheets";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { AlsoIn } from "./AlsoIn";
import { IngredientFields } from "./IngredientFields";
import { ProviderPickerField } from "./ProviderPickerField";
import { ScheduleFields } from "./ScheduleFields";
import { SchedulePills } from "./SchedulePills";
import { formString } from "~/lib/core/form";
import { RichText } from "~/lib/i18n/RichText";
import { pillChoice } from "~/lib/medications/pillTimes";
import { MEDICATION_TYPES } from "@caretook/data/domain";

/** The scan's screen, its rules and its camera: only once it's opened. */
const MedicationScan = lazy(() => import("./MedicationScan"));
/** The number of the scan that filled a field, none's 0: its key, so it starts afresh with each. */
const keyOf = (field: { scan: number } | undefined) => field?.scan ?? 0;
const directionsUnread = (error: unknown) => console.error("The directions' reader didn't load", error);
const loadDirectionsSay = () => optionalChunk(() => import("~/lib/medications/directionsSay"));

/** A one-line text field, posting `name`. */
function TextField({
  label,
  name,
  defaultValue,
  value,
  max,
  issues,
  placeholder,
  onChange,
}: {
  label: string;
  name: (typeof FIELD)[keyof typeof FIELD];
  defaultValue?: string | null;
  /** In place of `defaultValue`: the form holds the text. */
  value?: string;
  max: number;
  issues: FieldIssue[];
  placeholder?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <Field label={label} error={issueFor(issues, name)} kind="input">
      {(control) => (
        <input
          {...control}
          name={name}
          maxLength={max}
          {...(value === undefined ? { defaultValue: defaultValue ?? "" } : { value })}
          placeholder={placeholder}
          autoComplete="off"
          onChange={onChange && ((e) => onChange(e.target.value))}
        />
      )}
    </Field>
  );
}

/** All a form would post, as one text to compare. */
const postedText = (form: HTMLFormElement | null) => JSON.stringify(form ? [...new FormData(form)] : []);

/** The issue paths shown on the Details and Refills tabs (the rest are on Essentials). */
const DETAILS_PATHS: readonly string[] = [FIELD.form, FIELD.directions, FIELD.reason, FIELD.startedOn];
const REFILLS_PATHS: readonly string[] = [
  FIELD.refillsLeft,
  FIELD.rxNumber,
  FIELD.lastFilledOn,
  FIELD.quantity,
];

/** The fields a scan may fill in doubt, in the form's order, each with the tab it stands on. */
const LOOK_FIELDS = [
  { key: "name", tab: "essentials" },
  { key: "strength", tab: "essentials" },
  { key: "prescriber", tab: "essentials" },
  { key: "pharmacy", tab: "essentials" },
  { key: "schedule", tab: "essentials" },
  { key: "form", tab: "details" },
  { key: "directions", tab: "details" },
  { key: "refillsLeft", tab: "refills" },
  { key: "rxNumber", tab: "refills" },
  { key: "lastFilledOn", tab: "refills" },
  { key: "quantity", tab: "refills" },
] as const;
type LookKey = (typeof LOOK_FIELDS)[number]["key"];

/** How long a form just opened tries to take the focus: longer than any sheet takes to close. */
const REVEAL_FOR_MS = 1000;

/**
 * Focuses the form's field at `selector`, in the middle of the screen, from the next frame on. A sheet still closing
 * over the form (Jot's, which was left for it) keeps the page from taking focus, so it is tried each frame until the
 * field has it, the person is in another field, or the time is up. Returns what calls it off.
 */
function revealSoon(form: RefObject<HTMLFormElement | null>, selector: string) {
  const until = performance.now() + REVEAL_FOR_MS;
  let tried = false;
  const reveal = () => {
    if (tried && form.current?.contains(document.activeElement)) return;
    tried = true;
    const field = form.current?.querySelector(selector);
    if (!field) return;
    revealField(form.current, field)?.scrollIntoView({ block: "center" });
    if (document.activeElement !== field && performance.now() < until) frame = requestAnimationFrame(reveal);
  };
  let frame = requestAnimationFrame(reveal);
  return () => cancelAnimationFrame(frame);
}

/**
 * Add or edit a medication. Posts to its route's clientAction, which
 * writes on the device (with its change entry, and any prescriber or
 * pharmacy added here); the shared Zod schema's messages show on the fields.
 * The status (completed, discontinued) isn't edited here: the status actions
 * do that. Adding one on a phone that can, a label scan fills what's still empty
 * (`fillFromScan`), each such field marked until it's changed.
 */
export function MedicationForm({
  medication,
  providers,
  passes,
  names,
  conditions = [],
  conditionIds = [],
  zoneNote,
  intervalAnchors = null,
  draft,
  today,
  essentials = false,
  startAt = null,
  handed = null,
  onDone,
  onScanned,
  onCancel,
}: {
  /** Editing this medication; omit to add one. */
  medication?: LocalMedication;
  /** Adding: what the fields start with (quick entry's "new med lisinopril 10 mg tablet"). */
  draft?: Pick<NewMedicationDraft, "name" | "strength" | "form" | "directions"> | null;
  /** Adding: the recipient's today ("YYYY-MM-DD"), what Started on starts with. */
  today?: string;
  providers: readonly LocalProvider[];
  /** The group's passes, deleted ones too (`useSchedulePasses`). */
  passes: readonly LocalPass[];
  names: readonly MedicationNameRow[];
  /** The recipient's live conditions, for the For field. */
  conditions?: readonly LocalCondition[];
  /** What the medication is for as the form opens. */
  conditionIds?: readonly string[];
  zoneNote: string | null;
  /** Editing: what Every few hours' Next dose at starts from (its loader's `loadIntervalAnchors`). */
  intervalAnchors?: IntervalAnchors | null;
  /**
   * The setup step's short form: the name, the strength and when it's taken as times of day, the rest under
   * "More details"; no tabs, so no Details or Refills unless a scan filled them.
   */
  essentials?: boolean;
  /** Where it opens: on the Refills tab, or at the Prescriber picker or the first ingredient, focused. Null: at its start. */
  startAt?: MedicationSheetPart | "ingredients" | null;
  /** Adding: a label scanned elsewhere (Jot), which the form starts filled from, marked as any scan's. */
  handed?: ScannedMedication | null;
  /** After a save; adding one passes the new medication's id. The form itself never navigates, but from a scan to the Dose sheet. */
  /** `entry`: the "started" entry a new medication was saved with. `beside`: what the save made beside the two. */
  onDone: (id?: string, entry?: string, beside?: SavedBeside) => void;
  /** Adding: a scanned list's medications were saved, and the form holds nothing of the person's to keep. */
  onScanned?: () => void;
  /** Without it there's no Cancel (the setup pages' form stays on its page). */
  onCancel?: () => void;
}) {
  const t = useText(medications);
  const scanWords = useText(scanText);
  const setupWords = useText(setupText);
  // Unready until each is switched on for production: a label's scan, and a whole list's (pasting is the list's).
  const labelScan = useFlag("labelScan");
  const listScan = useFlag("listScan");
  const words = useWords();
  const fetcher = useFetcher<ActionResult | CreateResult>();
  const { id: groupId } = useGroup();
  const navigate = useNavigate();
  const location = useLocation();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";
  // The usual dose as typed: the schedule's amounts show it as their placeholder.
  const [dose, setDose] = useState(medication?.dose ?? "");
  // A label handed over is the form's first scan: there is nothing typed for it to leave alone.
  const [opened] = useState<ScanFill>(() =>
    handed && !medication && readAnything(handed)
      ? fillFromScan({
          scan: handed,
          posted: new FormData(),
          before: {},
          touched: { type: false, schedule: false },
          providers,
          turn: 1,
        })
      : {},
  );
  const wasHanded = Object.keys(opened).length > 0;
  // A new medication starts on no type, unless a scan handed over guessed one: the type is optional.
  const [type, setType] = useState<MedicationType | null>(
    medication ? medication.type : (opened.type?.value ?? null),
  );

  // A field a scan fills starts afresh with its value (its key is the scan's number); the rest stay as they are.
  // `toForm`: the form held something of the person's as the scan opened, so a label fills it with no check.
  const [scanning, setScanning] = useState<false | { toForm: boolean }>(false);
  const [fill, setFill] = useState<ScanFill>(opened);
  const [scans, setScans] = useState(wasHanded ? 1 : 0);
  const touched = useRef({ type: false, schedule: false });
  // What is in it: the Strength box's text, or ingredient lines in its place.
  const [ingredients, setIngredients] = useState(() =>
    draftOf(
      medication?.ingredients ?? (wasHanded ? handed?.ingredients : null),
      opened.strength?.value ?? medication?.strength ?? draft?.strength,
    ),
  );
  /** The lines a scan put here, while nobody has changed them: the next scan's take their place. */
  const scannedLines = useRef(wasHanded && handed?.ingredients ? ingredients : null);
  const [hadLines] = useState(ingredients.lines.length > 0);
  const [savedIngredients] = useState(() => medication && draftOf(medication.ingredients));
  const ingredientNames = useMemo(() => draftNames(ingredients), [ingredients]);
  const { ingredientsIn } = useDrugNames();
  /** The name as it stands, for what other medicines share with it. */
  const [name, setName] = useState("");
  const within = useMemo(
    () => (ingredientNames.length ? { lines: ingredientNames.map((one) => ({ name: one })) } : null),
    [ingredientNames],
  );
  const nameNow = () => (formRef.current ? formString(new FormData(formRef.current), FIELD.name) : "");
  const scheduleKey = `${keyOf(fill.schedule)}-${fill.schedule?.follows ?? 0}`;
  // The setup step's short form shows a schedule as times of day to tap, where those can say it.
  const pills = essentials ? pillChoice(fill.schedule?.value ?? null, passes) : null;
  /** Which schedule fields stand in the form: each scan's afresh, and the full ones where a sync ends the pills. */
  const scheduleShown = `${pills ? "pills" : "fields"}-${scheduleKey}`;
  /** What the schedule fields posted before the person's hand was on them. */
  const scheduleWas = useRef<{ shown: string; passes: readonly LocalPass[]; text: string } | null>(null);
  /** The schedule as the person has changed it, null while it isn't one yet: what will be saved, for its words. */
  const [changedSchedule, setChangedSchedule] = useState<{
    shown: string;
    text: string;
    schedule: MedicationSchedule | null;
  } | null>(null);
  // By what is posted, not by a tap: a time added by its button sends no input event, and a calendar opened and
  // closed changes nothing.
  const scheduleSettled = () => {
    if (!formRef.current) return;
    const { schedule, text } = postedSchedule(new FormData(formRef.current));
    const was = scheduleWas.current;
    const changed = changedSchedule?.shown === scheduleShown;
    // Fields put in afresh, or med times synced under ones nobody has touched, are no change of the person's.
    if (was?.shown !== scheduleShown || (was.passes !== passes && !changed)) {
      scheduleWas.current = { shown: scheduleShown, passes, text };
      return;
    }
    if (text === was.text) {
      if (changed) setChangedSchedule(null);
      return;
    }
    if (!touched.current.schedule) {
      touched.current.schedule = true;
      // A time tapped or added by its button sends no input event, which is what takes a scan's mark off.
      formRef.current
        .querySelector('[data-scanned-field="schedule"]')
        ?.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (!changed || changedSchedule.text !== text)
      setChangedSchedule({ shown: scheduleShown, text, schedule });
  };
  /** The form holds something of the person's: typed, picked, or filled by a label's scan. */
  const edited = useRef(!!draft || wasHanded);
  /** What the form would post as it opened: a contact, a condition or a tag picked by tap sends no input event. */
  const start = useRef<string | null>(null);
  useEffect(() => {
    start.current = postedText(formRef.current);
  }, []);
  const holdsEdits = () => edited.current || postedText(formRef.current) !== start.current;
  // A list's rows are saved by the scan itself. The form, which they never touched, closes only when empty.
  const listScanned = () => {
    setScanning(false);
    if (!holdsEdits()) onScanned?.();
  };
  // Several were scanned from here and wait in Jot, open over this form (`useScanDoor`). Once Jot is closed with
  // none of them left waiting, a form nobody typed in has nothing left to do, and closes as after a list's scan.
  const inJot = useRef<readonly number[] | null>(null);
  const jotOpen = useQuickEntryOpen();
  const jotSeen = useRef(false);
  useEffect(() => {
    const lines = inJot.current;
    if (!lines) return;
    if (jotOpen) return void (jotSeen.current = true);
    if (!jotSeen.current) return;
    jotSeen.current = false;
    // Some still wait: the form stays, with the way back to them by its Scan button (`JotWaiting`), and this is
    // judged again when Jot next closes.
    if (scansNow().some((one) => lines.includes(one.id) && !one.added && !one.removed)) return;
    inJot.current = null;
    if (!holdsEdits()) onScanned?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- judged as Jot closes, by what the form holds then
  }, [jotOpen]);
  // The schedule a scan put in follows the directions as the person corrects them, until they set it themselves.
  const directionsNow = useRef<string | null>(null);
  useEffect(() => {
    if (scans) loadDirectionsSay().catch(directionsUnread);
  }, [scans]);
  const directionsTyped = (directions: string) => {
    if (!fill.schedule || touched.current.schedule) return;
    directionsNow.current = directions;
    void loadDirectionsSay()
      .then(({ directionsSay }) => directionsSay(directions, passes, new Date()))
      .catch((error: unknown) => {
        // What the corrected words say can't be told: the misread ones' times don't stand beside them.
        directionsUnread(error);
        return null;
      })
      .then((says) => {
        if (directionsNow.current !== directions || touched.current.schedule) return;
        setFill((now) => followDirections(now, says));
      });
  };
  /** How many times the ingredients were asked for: as the form opened, then by a scan's check. */
  const [toIngredients, setToIngredients] = useState(startAt === "ingredients" ? 1 : 0);
  const scanned = (read: ScannedMedication, part?: "ingredients") => {
    setScanning(false);
    if (!formRef.current || !readAnything(read)) return;
    if (part) setToIngredients((n) => n + 1);
    directionsNow.current = null;
    const posted = new FormData(formRef.current);
    const turn = scans + 1;
    const next = fillFromScan({
      scan: read,
      posted,
      before: fill,
      touched: touched.current,
      providers,
      turn,
    });
    // Lines stand where the Strength box was, and a scan's one text is no line's: they stay as they are, unless
    // they are a scan's own.
    const free = ingredients.lines.length
      ? ingredients === scannedLines.current
      : next.strength?.scan === turn || !ingredients.strength.trim();
    if (free && (read.ingredients || ingredients.lines.length)) {
      const filled = draftOf(read.ingredients, next.strength?.scan === turn ? next.strength.value : "");
      scannedLines.current = read.ingredients ? filled : null;
      setIngredients(filled);
    } else if (ingredients.lines.length) next.strength = fill.strength;
    else if (next.strength?.scan === turn) {
      const { value } = next.strength;
      setIngredients((now) => ({ ...now, strength: value }));
    }
    setFill(next);
    setScans(turn);
    // The scans' latest guess at the type, or none: never over the person's own choice.
    if (!touched.current.type) setType(next.type?.value ?? null);
  };
  // The sheet counts a value that lands well after a tap as a sync's, and closing it would then ask nothing: an
  // input event says these are the person's.
  useLayoutEffect(() => {
    if (scans) formRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [scans]);
  const markOf = (field: { value: string; doubt?: boolean } | undefined) =>
    field?.value ? (field.doubt ? "doubt" : "scanned") : null;
  const pickerMark = (role: "prescriber" | "pharmacy") =>
    fill[role]?.value.id || fill[role]?.value.newName ? (fill[role].doubt ? "doubt" : "scanned") : null;
  /** Proposed from the directions, or in doubt where it is only near what they say. */
  const scheduleMark = fill.schedule?.proposed ? (fill.schedule.doubt ? "doubt" : "proposed") : null;
  // A doubt the person has looked at (they changed the field) is off the list, and no longer colours its tab.
  const [seen, setSeen] = useState<readonly string[]>([]);
  /** A field as this scan put it there; the schedule as the directions last gave it. */
  const lookKey = (key: LookKey) => `${key}-${key === "schedule" ? scheduleKey : keyOf(fill[key])}`;
  const lookMark = (key: LookKey) =>
    key === "schedule"
      ? scheduleMark
      : key === "prescriber" || key === "pharmacy"
        ? pickerMark(key)
        : markOf(fill[key]);
  const inDoubt = (key: LookKey) => lookMark(key) === "doubt" && !seen.includes(lookKey(key));
  const sawDoubt = (key: LookKey) => () => setSeen((all) => [...all, lookKey(key)]);
  /** The scanned fields in doubt and not yet changed: the line that names them, each tab's dot and each mark. */
  const toLook = LOOK_FIELDS.filter(({ key }) => inDoubt(key));
  const looks = (tab: (typeof LOOK_FIELDS)[number]["tab"]) => toLook.some((field) => field.tab === tab);
  const lookLabel: Record<LookKey, string> = {
    name: t("form.name"),
    strength: t("form.strength"),
    prescriber: t("providers.prescriber.title"),
    pharmacy: t("providers.pharmacy.title"),
    schedule: t(essentials ? "pills.title" : "schedule.title"),
    form: t("form.form"),
    directions: t("form.directions"),
    refillsLeft: t("form.refillsLeft"),
    rxNumber: t("form.rxNumber"),
    lastFilledOn: t("form.lastFilled"),
    quantity: t("form.quantity"),
  };
  /** A tap on a field's name in the line: its tab opens, and the field takes the focus. */
  const lookAt = (key: LookKey) => {
    const box = formRef.current?.querySelector(`[data-scanned-field="${key}"]`);
    revealField(
      formRef.current,
      box?.querySelector('input:not([type="hidden"]), select, textarea, button') ?? undefined,
    )?.scrollIntoView({ block: "center" });
  };
  /** How many fields the scans filled, for the one line that says so. */
  const filledCount = Object.entries(fill).filter(([key, field]) => {
    if (key === "nameRead" || !field || !("value" in field)) return false;
    const value: unknown = field.value;
    if (typeof value === "string") return !!value;
    return key === "prescriber" || key === "pharmacy" ? !!pickerMark(key) : !!value;
  }).length;

  // A save goes to `onDone`; a refusal moves focus to the first field it's about.
  const handled = useRef<ActionResult | CreateResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) {
      if ("id" in fetcher.data) onDone(fetcher.data.id, fetcher.data.entry, fetcher.data.beside);
      else onDone();
      return;
    }
    const form = formRef.current;
    // The first field marked invalid, else a picker with an error. In the Times list that's the first
    // med time, or the first added time when the message is about the times themselves.
    const invalid = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const addedTime =
      !issueFor(fetcher.data.issues, "schedule.passes") && issueFor(fetcher.data.issues, "schedule.times")
        ? invalid?.querySelector("[data-time-slot]")
        : null;
    const target =
      invalid instanceof HTMLFieldSetElement
        ? (addedTime ?? invalid).querySelector<HTMLElement>('input:not([type="hidden"]), select, button')
        : (invalid ??
          form?.querySelector<HTMLElement>(
            '[data-provider-picker]:has([data-picker-error]) input:not([type="hidden"]), [data-conditions-picker]:has([data-picker-error]) input:not([type="hidden"])',
          ));
    // On another tab, its tab opens first: on the next frame, outside this effect, where FormTabs'
    // flushSync renders the switch before the focus (ProviderForm does the same).
    if (target) requestAnimationFrame(() => revealField(form, target));
  }, [fetcher.state, fetcher.data, onDone]);

  // Once the sheet has taken focus itself: a field with focus inside it keeps it.
  useEffect(() => {
    if (startAt !== "providers") return;
    return revealSoon(formRef, '[data-provider-picker="prescriber"] :is(input:not([type="hidden"]), button)');
  }, [startAt]);
  // The same way: a sheet just opened, or the scanner just closed over this form, moves focus itself first.
  useEffect(() => {
    if (!toIngredients) return;
    return revealSoon(formRef, '[data-ingredients] input:not([type="hidden"])');
  }, [toIngredients]);

  const unshown = issues.filter((i) => !isFieldIssue(i.path));
  const general =
    result && !result.ok && (issues.length === 0 || unshown.length > 0)
      ? (unshown[0]?.message ?? result.error)
      : undefined;
  const hasIssue = (paths: readonly string[]) => issues.some((i) => paths.includes(i.path));

  // Saved values (or quick entry's draft) on a tab mark it, so editing never hides them.
  const detailsSaved =
    !!(fill.form?.value || fill.directions?.value) ||
    !!(medication?.form ?? draft?.form) ||
    !!(medication?.directions ?? draft?.directions) ||
    !!medication?.reason;
  const refillsSaved =
    !!(fill.refillsLeft?.value || fill.rxNumber?.value || fill.lastFilledOn?.value || fill.quantity?.value) ||
    (!!medication &&
      (medication.refillsLeft !== null ||
        !!medication.rxNumber ||
        !!medication.lastFilledOn ||
        !!medication.quantity));

  const nameField = (
    <ScannedMark
      key={`name-${keyOf(fill.name)}`}
      mark={markOf(fill.name)}
      field="name"
      onChanged={sawDoubt("name")}
    >
      <NameField
        defaultValue={fill.name?.value ?? medication?.name ?? draft?.name ?? ""}
        names={names}
        type={type}
        read={fill.nameRead}
        ingredientNames={ingredientNames}
        onName={setName}
        onPick={(label) => {
          // Only what the lists know as a combination: "Povidone-iodine" is one substance, and a name they
          // don't have (yet) may be too.
          if ((ingredientsIn(label)?.length ?? 0) > 1) setIngredients((now) => filledFrom(now, label));
        }}
        error={issueFor(issues, "name")}
      />
    </ScannedMark>
  );
  const typeField = (
    <ScannedMark key={`type-${keyOf(fill.type)}`} mark={markOf(fill.type)}>
      <ChoiceGroup
        name={FIELD.type}
        label={t("form.type")}
        options={MEDICATION_TYPES.map((value) => ({
          value,
          label: labelWords({ medicationType }, value, words),
        }))}
        value={type}
        onChange={(next) => {
          touched.current.type = true;
          setType(next);
        }}
        error={issueFor(issues, "type")}
        labelAside={
          type !== null && (
            <Button
              variant="link"
              data-clear-type=""
              onClick={() => {
                touched.current.type = true;
                setType(null);
              }}
            >
              <RichText
                of={medications}
                k="form.typeClear"
                parts={{ hidden: <span className="sr-only" /> }}
              />
            </Button>
          )
        }
      />
    </ScannedMark>
  );
  const strengthField = (
    <ScannedMark
      key={`strength-${keyOf(fill.strength)}`}
      mark={markOf(fill.strength)}
      field="strength"
      onChanged={sawDoubt("strength")}
    >
      <IngredientFields
        draft={ingredients}
        onChange={setIngredients}
        hadLines={hadLines}
        untouched={!!savedIngredients && sameDraft(ingredients, savedIngredients)}
        medicationName={nameNow}
        type={type}
        note={
          <AlsoIn
            className="pt-2"
            medication={{ id: medication?.id, name, ingredients: within, status: medication?.status }}
          />
        }
        box={
          <TextField
            label={t("form.strength")}
            name={FIELD.strength}
            value={ingredients.strength}
            max={MEDICATION_LIMITS.strength}
            issues={issues}
            placeholder={t("form.strengthHint")}
            onChange={(strength) => setIngredients((now) => ({ ...now, strength }))}
          />
        }
      />
    </ScannedMark>
  );
  const doseField = (
    <TextField
      label={t("form.dose")}
      name={FIELD.dose}
      defaultValue={medication?.dose}
      max={MEDICATION_LIMITS.dose}
      issues={issues}
      placeholder={t("form.doseHint")}
      onChange={setDose}
    />
  );
  const scheduleField = (
    <div onInput={scheduleSettled}>
      <ScannedMark
        key={`schedule-${scheduleKey}`}
        mark={scheduleMark}
        field="schedule"
        onChanged={sawDoubt("schedule")}
      >
        <ScheduleFields
          initial={fill.schedule?.value ?? medication?.schedule ?? null}
          passes={passes}
          dose={dose}
          issues={issues}
          zoneNote={zoneNote}
          intervalAnchors={intervalAnchors}
          onSettled={scheduleSettled}
        />
      </ScannedMark>
    </div>
  );
  const prescriberField = (
    <ScannedMark
      key={`prescriber-${keyOf(fill.prescriber)}`}
      mark={pickerMark("prescriber")}
      field="prescriber"
      onChanged={sawDoubt("prescriber")}
    >
      <ProviderPickerField
        kind="prescriber"
        providers={providers}
        initialId={fill.prescriber ? fill.prescriber.value.id : (medication?.prescriberId ?? null)}
        initialNew={fill.prescriber?.value.newName}
        error={issueFor(issues, "prescriberId")}
      />
    </ScannedMark>
  );
  const pharmacyField = (
    <ScannedMark
      key={`pharmacy-${keyOf(fill.pharmacy)}`}
      mark={pickerMark("pharmacy")}
      field="pharmacy"
      onChanged={sawDoubt("pharmacy")}
    >
      <ProviderPickerField
        kind="pharmacy"
        providers={providers}
        initialId={fill.pharmacy ? fill.pharmacy.value.id : (medication?.pharmacyId ?? null)}
        initialNew={fill.pharmacy?.value.newName}
        error={issueFor(issues, "pharmacyId")}
      />
    </ScannedMark>
  );
  const conditionsField = (
    <ConditionsField
      conditions={conditions}
      initialIds={conditionIds}
      error={issueFor(issues, CONDITION_IDS_PATH)}
    />
  );

  // The full form's first tab.
  const essentialFields = (
    <div className="space-y-1">
      {nameField}
      {typeField}
      {/* Side by side on phones too; ingredient lines take the whole width, over the dose. */}
      <div className="grid grid-cols-2 gap-x-3" data-strength-dose>
        <div className={ingredients.lines.length ? "col-span-2" : undefined}>{strengthField}</div>
        {doseField}
      </div>
      {scheduleField}
      {prescriberField}
      {pharmacyField}
      {conditionsField}
    </div>
  );

  // The setup step's short form: a name is enough. When it's taken is times of day to tap; the rest folds
  // under "More details", open when a scan filled something there. A schedule a scan proposed that the
  // times of day can't say (every few hours, a dose's own amount) keeps the full schedule fields, there.
  const scannedDetails = !!type || !!pickerMark("prescriber") || !!pickerMark("pharmacy") || !pills;
  // A scan that filled something under "More details" opens it, as a refused save does: once per scan.
  const scanOpens = useMemo(() => (scans && scannedDetails ? { scans } : undefined), [scans, scannedDetails]);
  // What will be saved, as it stands: the scan's schedule, or the person's own once they have changed it.
  const byHand = changedSchedule?.shown === scheduleShown ? changedSchedule : null;
  const inDetails = byHand ? byHand.schedule : fill.schedule?.value;
  const shortFields = (
    <div className="space-y-1">
      {nameField}
      {strengthField}
      {pills ? (
        <ScannedMark
          key={`pills-${scheduleKey}`}
          mark={scheduleMark}
          field="schedule"
          onChanged={sawDoubt("schedule")}
        >
          <SchedulePills initial={pills} passes={passes} onSettled={scheduleSettled} />
        </ScannedMark>
      ) : (
        <div className="fieldset" data-schedule-in-details="">
          <p className={FIELD_LABEL}>{t("pills.title")}</p>
          {inDetails && <p className="text-base">{scheduleText(inDetails, passes, null, words)}</p>}
          <p className={FIELD_HELP}>{t(byHand ? "pills.changedInDetails" : "pills.inDetails")}</p>
        </div>
      )}
      <MoreFields
        label={t("form.moreDetails")}
        startOpen={scannedDetails}
        refusal={(result && !result.ok ? result : undefined) ?? scanOpens}
      >
        <div className="space-y-1">
          {typeField}
          {doseField}
          {!pills && scheduleField}
          {conditionsField}
          {prescriberField}
          {/* A pharmacy is asked for only where a scan read one. */}
          {pickerMark("pharmacy") && pharmacyField}
        </div>
        {/* The short form ends at More details, so its Tags row is in here. */}
        {!medication && <HeldTags target="medication" />}
      </MoreFields>
    </div>
  );

  const details = (
    <div className="space-y-1">
      <ScannedMark
        key={`form-${keyOf(fill.form)}`}
        mark={markOf(fill.form)}
        field="form"
        onChanged={sawDoubt("form")}
      >
        <Field label={t("form.form")} error={issueFor(issues, "form")} kind="select">
          {(control) => (
            <select
              {...control}
              name={FIELD.form}
              defaultValue={fill.form?.value ?? medication?.form ?? draft?.form ?? ""}
            >
              <option value="">{t("form.formNone")}</option>
              {MEDICATION_FORMS.map((form) => (
                <option key={form} value={form}>
                  {labelWords({ medicationForm }, form, words)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </ScannedMark>

      <ScannedMark
        key={`directions-${keyOf(fill.directions)}`}
        mark={markOf(fill.directions)}
        field="directions"
        note={<DirectionsNote />}
        onChanged={sawDoubt("directions")}
      >
        <Field label={t("form.directions")} error={issueFor(issues, "directions")} kind="textarea">
          {(control) => (
            <textarea
              {...control}
              name={FIELD.directions}
              rows={2}
              maxLength={MEDICATION_LIMITS.directions}
              defaultValue={fill.directions?.value ?? medication?.directions ?? draft?.directions ?? ""}
              placeholder={t("form.directionsHint")}
              onInput={(e) => directionsTyped(e.currentTarget.value)}
            />
          )}
        </Field>
      </ScannedMark>

      <TextField
        label={t("form.reason")}
        name={FIELD.reason}
        defaultValue={medication?.reason}
        max={MEDICATION_LIMITS.reason}
        issues={issues}
        placeholder={t("form.reasonHint")}
      />

      {/* Dates its "started" entry on the timeline; editing it later moves the entry. */}
      <DayField
        label={t("form.startedOn")}
        name={FIELD.startedOn}
        defaultValue={medication ? medication.startedOn : today}
        error={issueFor(issues, FIELD.startedOn)}
      />
    </div>
  );

  const refills = (
    <div className="space-y-1">
      <div className="grid gap-x-3 sm:grid-cols-2">
        <ScannedMark
          key={`refillsLeft-${keyOf(fill.refillsLeft)}`}
          mark={markOf(fill.refillsLeft)}
          field="refillsLeft"
          onChanged={sawDoubt("refillsLeft")}
        >
          <Field label={t("form.refillsLeft")} error={issueFor(issues, "refillsLeft")} kind="input">
            {(control) => (
              <input
                {...control}
                type="number"
                inputMode="numeric"
                className={`${control.className ?? ""} no-stepper`}
                name={FIELD.refillsLeft}
                min={0}
                max={MEDICATION_LIMITS.refillsMax}
                step={1}
                defaultValue={fill.refillsLeft?.value ?? medication?.refillsLeft ?? ""}
              />
            )}
          </Field>
        </ScannedMark>
        <ScannedMark
          key={`rxNumber-${keyOf(fill.rxNumber)}`}
          mark={markOf(fill.rxNumber)}
          field="rxNumber"
          onChanged={sawDoubt("rxNumber")}
        >
          <TextField
            label={t("form.rxNumber")}
            name={FIELD.rxNumber}
            defaultValue={fill.rxNumber?.value ?? medication?.rxNumber}
            max={MEDICATION_LIMITS.rxNumber}
            issues={issues}
          />
        </ScannedMark>
      </div>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <ScannedMark
          key={`lastFilledOn-${keyOf(fill.lastFilledOn)}`}
          mark={markOf(fill.lastFilledOn)}
          field="lastFilledOn"
          onChanged={sawDoubt("lastFilledOn")}
        >
          <DayField
            label={t("form.lastFilled")}
            name={FIELD.lastFilledOn}
            defaultValue={fill.lastFilledOn?.value ?? medication?.lastFilledOn}
            error={issueFor(issues, FIELD.lastFilledOn)}
          />
        </ScannedMark>
        <ScannedMark
          key={`quantity-${keyOf(fill.quantity)}`}
          mark={markOf(fill.quantity)}
          field="quantity"
          onChanged={sawDoubt("quantity")}
        >
          <TextField
            label={t("form.quantity")}
            name={FIELD.quantity}
            defaultValue={fill.quantity?.value ?? medication?.quantity}
            max={MEDICATION_LIMITS.quantity}
            issues={issues}
            placeholder={t("form.quantityHint")}
          />
        </ScannedMark>
      </div>
    </div>
  );

  return (
    <>
      {!medication && (
        <ScanButton
          paste={scanWords("paste.button")}
          pdf={scanWords("paste.buttonPdf")}
          scans={labelScan || listScan}
          pastes={listScan}
          onClick={() => setScanning({ toForm: holdsEdits() })}
        >
          {essentials ? setupWords("scanFirst.medications") : scanWords("medication.button")}
        </ScanButton>
      )}
      {!medication && essentials && <OrTypeOne scans={labelScan || listScan} pastes={listScan} />}
      {/* Once for the form, in place of a mark under each field: nothing a scan filled is called confirmed. */}
      {scans > 0 && filledCount > 0 && (
        <Notice key={scans} className="mt-2" data-scan-filled="">
          <span className="sr-only">{scanWords("filled.heard", { count: filledCount })}</span>
          <span aria-hidden="true">{scanWords("filled.line")}</span>
        </Notice>
      )}
      {/* What the scan wasn't sure of, by name: a tap goes to the field, on whichever tab it is. */}
      {scans > 0 && toLook.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-scan-look="">
          <DoubtMark compact quiet />
          <span>{scanWords("filled.check")}</span>
          {toLook.map(({ key }) => (
            <Button
              key={key}
              size="sm"
              className="min-h-11"
              data-scan-look-field={key}
              onClick={() => lookAt(key)}
            >
              {lookLabel[key]}
            </Button>
          ))}
        </p>
      )}
      <fetcher.Form
        method="post"
        ref={formRef}
        className="space-y-1"
        noValidate
        onInput={() => (edited.current = true)}
        onChange={() => (edited.current = true)}
        onSubmit={submitOnce((e) => {
          if (unfinishedDay(e.currentTarget)) e.preventDefault();
        })}
        data-medication-form
      >
        <input type="hidden" name="intent" value={medication ? "update" : "create"} />

        {/* Every panel stays mounted: hidden tabs keep their values, submit them and count for Discard. */}
        {essentials ? (
          <>
            {shortFields}
            {/* What a scan filled is never hidden. */}
            {(detailsSaved || refillsSaved) && (
              <>
                {details}
                {refills}
              </>
            )}
          </>
        ) : (
          <FormTabs
            label={t("form.sections")}
            defaultTab={startAt === "refills" ? "refills" : undefined}
            tabs={[
              {
                id: "essentials",
                label: t("form.essentials"),
                panel: essentialFields,
                hasContent: looks("essentials"),
                check: true,
              },
              {
                id: "details",
                label: t("form.details"),
                panel: details,
                hasContent: detailsSaved,
                check: looks("details"),
                error: hasIssue(DETAILS_PATHS),
              },
              {
                id: "refills",
                label: t("form.refills"),
                panel: refills,
                hasContent: refillsSaved,
                check: looks("refills"),
                error: hasIssue(REFILLS_PATHS),
              },
            ]}
          />
        )}

        {!medication && !essentials && <HeldTags target="medication" />}

        {general && (
          <Message tone="error" data-form-error="">
            {general}
          </Message>
        )}

        <FormFooter
          submitLabel={medication ? t("form.save") : t("form.add")}
          busy={busy}
          cancel={onCancel ? { label: t("form.cancel"), onCancel } : undefined}
        />
      </fetcher.Form>
      {scanning && (
        <Suspense>
          <MedicationScan
            passes={passes}
            providers={providers}
            toForm={scanning.toForm}
            onDone={scanned}
            onScanned={listScanned}
            // Only a new medicine's form scans (the button isn't on one that exists), so one scan may follow another.
            onMany={(lines) => {
              setScanning(false);
              inJot.current = lines;
            }}
            onDoseSheet={(medicationId) => {
              setScanning(false);
              // The add sheet's own place in the history goes to the Dose sheet, which closes to where that was opened
              // from; a setup page is come back to.
              void navigate(appUrls.medicationListDose(groupId, medicationId), {
                replace: !essentials,
                state: essentials || openedFromApp(location.state) ? SHEET_LINK_STATE : null,
              });
            }}
            onCancel={() => setScanning(false)}
          />
        </Suspense>
      )}
    </>
  );
}
