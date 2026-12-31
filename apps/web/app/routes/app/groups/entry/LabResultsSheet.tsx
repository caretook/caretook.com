import type { LabFlag, LabResult } from "@caretook/data/schema";
import type { OwnLabTest } from "~/lib/timeline/labTestPicks";
import type { ReadResults, ResultBlock, ResultDraft, ResultField } from "~/lib/timeline/labResultsForm";

import { common, entrySections, vitalText } from "@caretook/data/i18n";
import { LAB_FLAGS, LAB_VALUE_LIMITS } from "@caretook/data/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ADD_ROW_LOOK,
  AddRow,
  Button,
  ChoiceGroup,
  Field,
  FormFooter,
  Message,
  Sheet,
} from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { feltSave } from "~/lib/core/savedTap";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useOwnLabTests } from "~/lib/timeline/labHistory.sync";
import { labTestPicks } from "~/lib/timeline/labTestPicks";
import { numberMarks, readResults, resultBlock } from "~/lib/timeline/labResultsForm";

/**
 * A report's values by hand: a block per test, each with Remove, then "Add
 * another test", which only appends (with none yet, one blank block is there).
 * A test's name is suggested as it is typed, the group's own first; a pick
 * fills an empty unit too, and any other name can be typed.
 * Save writes the whole list, leaving out a block with nothing in it; saved
 * unchanged, it writes nothing. A refused save shows each problem on its field
 * and keeps what was typed.
 */
export function LabResultsSheet({
  groupId,
  results,
  onSave,
  saveError,
  onClose,
}: {
  groupId: string;
  results: LabResult[];
  /** Writes the whole list; resolves to whether it was saved. */
  onSave: (results: LabResult[]) => Promise<boolean>;
  /** Why the last write was refused. */
  saveError: string | null;
  onClose: () => void;
}) {
  const t = useText(entrySections);
  const kit = useText(common);
  const { locale } = useWords();
  const own = useOwnLabTests(groupId);
  // As it opened: a sync while it's open changes neither the fields nor what they're compared with.
  const [marks] = useState(() => numberMarks(locale));
  const [stored] = useState(results);
  const [blocks, setBlocks] = useState<ResultBlock[]>(() =>
    (stored.length ? stored : [null]).map((result, key) => resultBlock(key, result, marks)),
  );
  const nextKey = useRef(blocks.length);
  const [problems, setProblems] = useState<Extract<ReadResults, { ok: false }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  // A refused save goes to its first problem.
  useEffect(() => {
    if (problems) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [problems]);

  // A new block takes focus to its name; a removed one gives it to the add button.
  const [focusOn, setFocusOn] = useState<{ selector: string } | null>(null);
  useEffect(() => {
    if (focusOn) form.current?.querySelector<HTMLElement>(focusOn.selector)?.focus();
  }, [focusOn]);

  const change = (key: number, patch: Partial<ResultDraft>) =>
    setBlocks((all) => all.map((b) => (b.key === key ? { ...b, draft: { ...b.draft, ...patch } } : b)));
  const add = () => {
    const key = nextKey.current++;
    setBlocks((all) => [...all, resultBlock(key, null, marks)]);
    setFocusOn({ selector: `[name="${inputName(key, "name")}"]` });
  };
  const remove = (key: number) => {
    setBlocks((all) => all.filter((b) => b.key !== key));
    setFocusOn({ selector: "[data-add-result]" });
  };

  const save = async () => {
    // A ref: a second press lands before `busy` does.
    if (saving.current) return;
    const read = readResults(blocks, stored, marks, {
      thousands: t("labResults.thousands"),
      notNumber: t("labResults.notNumber"),
      generic: kit("errors.generic"),
    });
    setRefused(false);
    setProblems(read.ok ? null : read);
    if (!read.ok) return;
    if (!read.changed) return onClose();
    saving.current = true;
    setBusy(true);
    try {
      if (await onSave(read.results)) {
        feltSave("form");
        onClose();
      } else setRefused(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t(stored.length ? "labResults.editResults" : "labResults.addResults")}
    >
      <form
        ref={form}
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        data-results-form=""
      >
        {blocks.map((block) => (
          <ResultFields
            key={block.key}
            block={block}
            own={own}
            errors={problems?.errors.get(block.key)}
            onChange={(patch) => change(block.key, patch)}
            onRemove={() => remove(block.key)}
          />
        ))}
        {problems?.listError && <Message tone="error">{problems.listError}</Message>}
        <AddRow ruled={blocks.length > 0}>
          <Button {...ADD_ROW_LOOK} onClick={add} data-add-result="">
            {t(blocks.length ? "labResults.addAnother" : "labResults.addTest")}
          </Button>
        </AddRow>
        {refused && <Message tone="error">{saveError ?? kit("errors.generic")}</Message>}
        <FormFooter
          submitLabel={kit("actions.save")}
          busy={busy}
          busyLabel={kit("actions.saving")}
          cancel={{ label: kit("kit.cancel"), onCancel: onClose }}
        />
      </form>
    </Sheet>
  );
}

const inputName = (key: number, field: ResultField) => `results.${key}.${field}`;
/** The radio for no flag: an empty value wouldn't tell it from nothing chosen. */
const NO_FLAG = "none";

/** One test's fields, under its name as a heading with Remove (a vital reading's look). */
function ResultFields({
  block: { key, draft },
  own,
  errors,
  onChange,
  onRemove,
}: {
  block: ResultBlock;
  /** The group's tests, for the name's suggestions. */
  own: readonly OwnLabTest[];
  errors: Partial<Record<ResultField, string>> | undefined;
  onChange: (patch: Partial<ResultDraft>) => void;
  onRemove: () => void;
}) {
  const t = useText(entrySections);
  const kit = useText(common);
  const flags = useText(vitalText);
  const name = draft.name.trim() || t("labResults.newTest");
  const field = (which: "result" | "unit" | "low" | "high" | "rangeText", required = false) => (
    <Field kind="input" label={t(`labResults.${which}`)} error={errors?.[which]} required={required}>
      {(control) => (
        <input
          {...control}
          name={inputName(key, which)}
          type="text"
          autoComplete="off"
          value={draft[which]}
          onChange={(event) => onChange({ [which]: event.target.value })}
        />
      )}
    </Field>
  );
  return (
    <fieldset
      className="fieldset border-base-300 min-w-0 border-t pt-3 first:border-t-0 first:pt-0"
      data-result-block=""
    >
      {/* Floated, so the rule sits above the heading rather than through it. */}
      <legend className="float-left flex w-full items-center justify-between gap-2 pb-1 text-base font-semibold">
        <span className="min-w-0 wrap-anywhere">{name}</span>
        <Button
          variant="outlined"
          size="sm"
          onClick={onRemove}
          aria-label={kit("kit.remove", { label: name })}
          data-remove-result=""
        >
          {t("labResults.remove")}
        </Button>
      </legend>
      <div className="w-full">
        <TestField
          name={inputName(key, "name")}
          draft={draft}
          own={own}
          error={errors?.name}
          onChange={onChange}
        />
        <div className="grid grid-cols-2 gap-x-2">
          {field("result", true)}
          {field("unit")}
          {field("low")}
          {field("high")}
        </div>
        {field("rangeText")}
        <ChoiceGroup<LabFlag | typeof NO_FLAG>
          name={inputName(key, "flag")}
          label={t("labResults.flag")}
          options={[
            { value: NO_FLAG, label: t("labResults.noFlag") },
            ...LAB_FLAGS.map((value) => ({ value, label: flags(`lab.${value}`) })),
          ]}
          value={draft.flag || NO_FLAG}
          onChange={(flag) => onChange({ flag: flag === NO_FLAG ? "" : flag })}
          error={errors?.flag}
        />
      </div>
    </fieldset>
  );
}

/**
 * A test's name: a combo box whose text is the name, with suggestions once you type (`labTestPicks`), each beside
 * the other name that found it. Only a pick fills it, and fills the unit with it where that is still empty.
 */
function TestField({
  name,
  draft,
  own,
  error,
  onChange,
}: {
  name: string;
  draft: ResultDraft;
  own: readonly OwnLabTest[];
  error: string | undefined;
  onChange: (patch: Partial<ResultDraft>) => void;
}) {
  const t = useText(entrySections);
  const language = useLanguage();
  const picks = useMemo(() => labTestPicks(draft.name, own, language), [draft.name, own, language]);
  return (
    <Field kind="input" label={t("labResults.test")} error={error} required>
      {(control) => (
        <ComboBox
          label={t("labResults.test")}
          options={picks.map((pick) => ({ id: pick.name, label: pick.name, description: pick.also }))}
          inputValue={draft.name}
          onInputChange={(typed) => onChange({ name: typed })}
          onSelect={(picked) => {
            const unit = picks.find((pick) => pick.name === picked)?.unit;
            onChange({ name: picked, ...(unit && !draft.unit.trim() && { unit }) });
          }}
          emptyText={t("labResults.noSuggestions")}
          opensOn="typing"
          submitsOnEnter
          control={{ ...control, name, maxLength: LAB_VALUE_LIMITS.name }}
        />
      )}
    </Field>
  );
}
