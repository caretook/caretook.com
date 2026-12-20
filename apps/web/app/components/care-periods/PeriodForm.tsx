import type { CarePeriodType } from "@caretook/data/schema";
import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { PeriodPrefillValues } from "~/lib/care-periods/periodSheets";
import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { CARE_PERIOD_LIMITS, CARE_PERIOD_TYPES } from "@caretook/data/schema";
import { CheckField, Collapse, Field, FormFooter, IconSelect, Message, unfinishedDay } from "~/components/ui";
import { FIELD_HELP } from "~/components/ui/styles";
import { DateTimeField } from "~/components/ui/date";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods, common } from "@caretook/data/i18n";
import { periodTypeMeta, periodTypeText } from "~/lib/care-periods/periodDisplay";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { FIELD, isFieldIssue } from "~/lib/care-periods/periodFormData";

/** The fields the place region holds. */
const PLACE_FIELDS: readonly string[] = [
  FIELD.placeProviderId,
  FIELD.newPlace,
  FIELD.label,
  FIELD.placeDetail,
];
import { PlacePickerField } from "./PlacePickerField";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * Start a care period, or add one in the past; with `period`, edit that one
 * (its values fill the form, and a moved start moves its neighbours' ends). Posts to its route's
 * clientAction, which writes on the device (with a place added here, in one
 * transaction); the kind is an `IconSelect`, and the place, unit and room fold
 * away (`Collapse`) while the kind is Home or unpicked, unless the period has
 * them; the shared Zod schema's messages show on the fields. The
 * start defaults to now, in the recipient's zone, and can't be later.
 */
export function PeriodForm({
  period,
  prefill,
  providers,
  timeZone,
  zoneNote,
  essentials,
  onDone,
  onCancel,
}: {
  /** The period being edited; the form starts from its values. */
  period?: LocalCarePeriod;
  prefill: PeriodPrefillValues;
  providers: readonly LocalProvider[];
  /** The recipient's zone: the start is shown and saved in it. */
  timeZone: string;
  zoneNote: string | null;
  /**
   * Only the kind, the place (always open), a label when the kind is Other
   * and the start as a date (posted date-only); no room, no date-only box.
   */
  essentials?: boolean;
  onDone: () => void;
  /** Without it there's no Cancel (the setup pages' form stays on its page). */
  onCancel?: () => void;
}) {
  const t = useText(carePeriods);
  const shared = useText(common);
  const language = useLanguage();
  const typeOptions = useMemo(
    () =>
      CARE_PERIOD_TYPES.map((type) => ({
        value: type,
        label: periodTypeText(type, language),
        icon: periodTypeMeta(type).icon,
      })),
    [language],
  );
  const fetcher = useFetcher<ActionResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";
  const start = period
    ? {
        type: period.type,
        startedAt: period.startedAt,
        dateOnly: period.dateOnly,
        placeProviderId: period.placeProviderId,
      }
    : prefill;
  const [type, setType] = useState<CarePeriodType | "">(start.type ?? "");
  const [dateOnlyChoice, setDateOnly] = useState(start.dateOnly);
  const dateOnly = essentials || dateOnlyChoice;
  const hasPlace = Boolean(period?.label || period?.placeDetail || start.placeProviderId);
  // Open, too, while one of its fields was refused, so the error shows.
  const placeRefused = issues.some((i) => PLACE_FIELDS.includes(i.path));
  const placeOpen = hasPlace || placeRefused || (type !== "" && type !== "home");
  // The latest start the field takes: now, as the sheet opened.
  const [max] = useState(() => new Date().toISOString());

  // A save closes the sheet; a refusal moves focus to the first field it's about.
  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) {
      onDone();
      return;
    }
    const form = formRef.current;
    const invalid = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const target =
      invalid ??
      form?.querySelector<HTMLElement>(
        '[data-place-picker]:has([data-picker-error]) input:not([type="hidden"])',
      );
    target?.focus();
  }, [fetcher.state, fetcher.data, onDone]);

  const unshown = issues.filter((i) => !isFieldIssue(i.path));
  const general =
    result && !result.ok && (issues.length === 0 || unshown.length > 0)
      ? (unshown[0]?.message ?? result.error)
      : undefined;

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce((event) => {
        // A start with a blank part would save the earlier one.
        if (unfinishedDay(event.currentTarget)) event.preventDefault();
      })}
      data-period-form
    >
      <IconSelect
        name={FIELD.type}
        label={t("form.type")}
        options={typeOptions}
        value={type}
        onChange={(value) => setType(value as CarePeriodType)}
        placeholder={t("form.typePlaceholder")}
        error={issueFor(issues, FIELD.type)}
        required
        data-period-type=""
      />

      {/* The place reads big to small (place, unit, room); it folds away for Home unless the period has one. */}
      <Collapse open={essentials || placeOpen} data-period-place="">
        <div className="space-y-1">
          <PlacePickerField
            providers={providers}
            initialId={start.placeProviderId}
            error={issueFor(issues, FIELD.placeProviderId)}
          />

          {/* Unit and room share a row on the full form. */}
          <div className={essentials ? undefined : "grid grid-cols-2 gap-x-3"}>
            {(!essentials || type === "other") && (
              <Field
                label={t("form.label")}
                kind="input"
                error={issueFor(issues, FIELD.label)}
                required={type === "other"}
              >
                {(control) => (
                  <input
                    {...control}
                    name={FIELD.label}
                    defaultValue={period?.label ?? undefined}
                    maxLength={CARE_PERIOD_LIMITS.label}
                    placeholder={type === "other" ? t("form.labelExampleOther") : t("form.labelExample")}
                    autoComplete="off"
                  />
                )}
              </Field>
            )}

            {!essentials && (
              <Field label={t("form.room")} kind="input" error={issueFor(issues, FIELD.placeDetail)}>
                {(control) => (
                  <input
                    {...control}
                    name={FIELD.placeDetail}
                    defaultValue={period?.placeDetail ?? undefined}
                    maxLength={CARE_PERIOD_LIMITS.placeDetail}
                    placeholder={t("form.roomExample")}
                    autoComplete="off"
                  />
                )}
              </Field>
            )}
          </div>
        </div>
      </Collapse>

      <div data-period-start>
        <DateTimeField
          name={FIELD.startedAt}
          label={dateOnly ? t("form.startedOn") : t("form.started")}
          granularity={dateOnly ? "day" : "minute"}
          defaultValue={start.startedAt ?? undefined}
          max={max}
          timeZone={timeZone}
          error={issueFor(issues, FIELD.startedAt)}
          required
        />
        {essentials ? (
          <input type="hidden" name={FIELD.dateOnly} value="on" />
        ) : (
          <div className="mt-1 flex items-center justify-between gap-3">
            <CheckField
              size="sm"
              name={FIELD.dateOnly}
              label={t("form.dateOnly")}
              checked={dateOnly}
              onChange={(e) => setDateOnly(e.target.checked)}
            />
            {zoneNote && <p className={`${FIELD_HELP} text-end text-xs`}>{zoneNote}</p>}
          </div>
        )}
        {essentials && zoneNote && <p className="text-muted text-sm">{zoneNote}</p>}
      </div>

      {general && (
        <Message tone="error" data-form-error="">
          {general}
        </Message>
      )}

      <FormFooter
        submitLabel={period ? t("form.saveChanges") : t("form.saveNew")}
        busy={busy}
        cancel={onCancel ? { label: shared("kit.cancel"), onCancel } : undefined}
      />
    </fetcher.Form>
  );
}
