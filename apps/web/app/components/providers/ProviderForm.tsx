import type { NewProviderDraft, ProviderType } from "@caretook/data/schema";
import type { ActionResult, CreateResult, FieldIssue } from "~/lib/core/api";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { ReactNode } from "react";

import { Fragment, lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useFetcher } from "react-router";
import {
  common,
  labelWords,
  providerParts,
  providerShell,
  scan as scanText,
  setup as setupText,
} from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { canBeAt, canHavePlaces, PROVIDER_LIMITS } from "@caretook/data/schema";
import { PhoneFields } from "~/components/contact";
import { OrTypeOne } from "~/components/install";
import { ScanButton } from "~/components/scan";
import { HeldTags } from "~/components/tags";
import {
  CheckField,
  ChoiceGroup,
  Field,
  FormFooter,
  Message,
  MoreFields,
  revealField,
} from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { specialtySuggestions } from "~/lib/providers/specialties";
import { FIELD, KIND_CHOICES, sideOf } from "~/lib/providers/providerFormData";
import { ProvidersPickerField } from "./ProvidersPickerField";

/** Each side's fields after the name and the first phone, in order. */
const FIELD_ORDER = {
  person: ["kind", "specialty", "places", "phones", "email", "address", "website"],
  place: ["kind", "specialty", "address", "hours", "website", "phones", "email", "places"],
} as const;
type MoreField = (typeof FIELD_ORDER)["person" | "place"][number];
/** How to reach someone. */
const REACH: ReadonlySet<MoreField> = new Set(["phones", "email", "address"]);

/** The first phone's number, shown above the fold; every other issue is about a field behind it. */
const FIRST_PHONE = "phones.0.number";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/** The scan's screen and its rules: only once it's opened. */
const ContactScan = lazy(() => import("./ContactScan"));

/**
 * Add or edit a provider. Posts to the clientAction of the route it's on
 * (a provider sheet's, the setup page's), which writes on the device; the shared Zod schema's messages show on the
 * fields. `providers` are the group's, whose places a person or a lab can work
 * at; a place typed by name is saved with it. Adding asks for a person or a
 * place, a name and a phone, the rest behind "More details" (open when it holds
 * something); editing shows everything, and a person stays a person. One who is a
 * member has no phones, email or address here: their own sheet holds those.
 */
export function ProviderForm({
  provider,
  initialType = "person",
  providers,
  draft,
  onDone,
  onScanned,
  onCancel,
  setup = false,
}: {
  /** Editing this provider; omit to add one. */
  provider?: LocalProvider;
  /** Adding: what the fields start with (quick entry's "add provider Dr Kim cardiology 555-0100"). */
  draft?: Pick<NewProviderDraft, "name" | "specialty" | "practiceId" | "phone" | "address"> | null;
  initialType?: ProviderType;
  providers: readonly LocalProvider[];
  /** After a save; adding one passes the new provider's id. The form itself never navigates. */
  onDone: (id?: string) => void;
  /** Adding: a scanned page's contacts were saved, and the form holds nothing of the person's to keep. */
  onScanned?: () => void;
  /** Omit for no Cancel (the setup page's form stays on its page). */
  onCancel?: () => void;
  /** On setup's step: the scan button names what to scan, and a rule sets it apart from typing one in. */
  setup?: boolean;
}) {
  const t = useText(providerParts);
  const shell = useText(providerShell);
  const tCommon = useText(common);
  const words = useWords();
  const fetcher = useFetcher<ActionResult | CreateResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const scanWords = useText(scanText);
  const setupWords = useText(setupText);
  const listScan = useFlag("listScan");
  const [scanning, setScanning] = useState(false);
  /** The form holds something of the person's: typed or picked, or what quick entry started it with. */
  const edited = useRef(!!draft);
  const [type, setType] = useState<ProviderType>(provider?.type ?? initialType);
  // A past provider is never primary (B-2510): ticking one unticks the other.
  const [primary, setPrimary] = useState(provider?.isPrimary ?? false);
  const [past, setPast] = useState(provider?.status === "past");
  const specialtyListId = useId();

  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";

  // A save goes to `onDone`; a refusal moves focus to the first field it's about.
  const handled = useRef<ActionResult | CreateResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) onDone("id" in fetcher.data ? fetcher.data.id : undefined);
    else revealField(formRef.current);
  }, [fetcher.state, fetcher.data, onDone]);

  const fitsPlace = useCallback((placeType: string) => canBeAt(type, placeType), [type]);
  // Never the provider itself: a place being turned into a person still reads as a place here.
  const others = useMemo(() => providers.filter((p) => p.id !== provider?.id), [providers, provider?.id]);
  const draftPlace = draft?.practiceId;
  const general = result && !result.ok && issues.length === 0 ? result.error : undefined;

  const side = sideOf(type);
  const startsOpen =
    sideOf(initialType) !== initialType || !!(draft?.specialty || draft?.practiceId || draft?.address);
  // A place's own word for what it is, from before its form asked for it: shown only where one is saved.
  const givenSpecialty = provider?.specialty ?? draft?.specialty ?? "";
  const sideId = useId();

  const fields: Record<MoreField, ReactNode> = {
    kind: (
      <Field label={t("form.kind")} kind="select" error={issueFor(issues, "type")}>
        {(control) => (
          <select
            {...control}
            name={FIELD.type}
            value={type}
            onChange={(e) => {
              const picked = KIND_CHOICES[side].find((kind) => kind === e.currentTarget.value);
              if (picked) setType(picked);
            }}
          >
            {KIND_CHOICES[side].map((kind) => (
              <option key={kind} value={kind}>
                {kind === side ? t("form.kindNotSet") : labelWords({ providerType }, kind, words)}
              </option>
            ))}
          </select>
        )}
      </Field>
    ),
    specialty: (side === "person" || givenSpecialty) && (
      <>
        <Field label={t(`form.specialty.${type}`)} kind="input" error={issueFor(issues, "specialty")}>
          {(control) => (
            <input
              {...control}
              name={FIELD.specialty}
              maxLength={PROVIDER_LIMITS.specialty}
              defaultValue={givenSpecialty}
              placeholder={t(`form.specialtyHint.${type}`)}
              autoComplete="off"
              list={specialtyListId}
            />
          )}
        </Field>
        {/* Suggestions only (B-923): a typed value saves as typed. */}
        <datalist id={specialtyListId} data-specialty-suggestions>
          {specialtySuggestions(type, words).map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </>
    ),
    places: canHavePlaces(type) && (
      <ProvidersPickerField
        pickerId="places"
        name={FIELD.placeIds}
        newName={FIELD.newPlace}
        legend={t("form.worksAt")}
        chipsLabel={t("form.placesChips")}
        comboLabel={t("form.addPlace")}
        noun="place"
        placeholder={t("picker.place.find")}
        emptyText={t("form.noOtherPlaces")}
        fits={fitsPlace}
        providers={others}
        initialIds={provider?.placeIds ?? (draftPlace ? [draftPlace] : [])}
        error={issueFor(issues, "placeIds")}
      />
    ),
    phones: <PhoneFields initial={provider?.phones} issues={issues} after={provider ? 0 : 1} />,
    email: (
      <Field label={t("form.email")} kind="input" error={issueFor(issues, "email")}>
        {(control) => (
          <input
            {...control}
            name={FIELD.email}
            type="email"
            inputMode="email"
            maxLength={PROVIDER_LIMITS.email}
            defaultValue={provider?.email ?? ""}
            autoComplete="off"
          />
        )}
      </Field>
    ),
    address: (
      <Field label={t("form.address")} kind="textarea" error={issueFor(issues, "address")}>
        {(control) => (
          <textarea
            {...control}
            name={FIELD.address}
            rows={2}
            maxLength={PROVIDER_LIMITS.address}
            defaultValue={provider?.address ?? draft?.address ?? ""}
          />
        )}
      </Field>
    ),
    hours: (
      <Field label={t("form.hours")} kind="input" error={issueFor(issues, "hours")}>
        {(control) => (
          <input
            {...control}
            name={FIELD.hours}
            maxLength={PROVIDER_LIMITS.hours}
            defaultValue={provider?.hours ?? ""}
            placeholder={t("form.hoursHint")}
            autoComplete="off"
          />
        )}
      </Field>
    ),
    website: (
      <Field label={t("form.website")} kind="input" error={issueFor(issues, "website")}>
        {(control) => (
          <input
            {...control}
            name={FIELD.website}
            inputMode="url"
            maxLength={PROVIDER_LIMITS.website}
            defaultValue={provider?.website ?? ""}
            placeholder={t("form.websiteHint")}
            autoComplete="off"
          />
        )}
      </Field>
    ),
  };
  const more = (
    <>
      {/* Keyed, so a field both sides have keeps what was typed when the side changes. */}
      {FIELD_ORDER[side].map(
        (key) => !(provider?.memberId && REACH.has(key)) && <Fragment key={key}>{fields[key]}</Fragment>,
      )}
      <fieldset className="fieldset gap-2 pt-2">
        <legend className="sr-only">{t("form.status")}</legend>
        <CheckField
          name={FIELD.isPrimary}
          label={t("primary")}
          help={t("form.primaryHelp")}
          checked={primary}
          onChange={(e) => {
            setPrimary(e.currentTarget.checked);
            if (e.currentTarget.checked) setPast(false);
          }}
        />
        <CheckField
          name={FIELD.past}
          label={shell("past")}
          help={t("form.pastHelp")}
          checked={past}
          onChange={(e) => {
            setPast(e.currentTarget.checked);
            if (e.currentTarget.checked) setPrimary(false);
          }}
        />
      </fieldset>
      {!provider && <HeldTags target="provider" />}
    </>
  );

  const form = (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onInput={() => (edited.current = true)}
      onChange={() => (edited.current = true)}
      onSubmit={submitOnce()}
      data-provider-form
    >
      <input type="hidden" name="intent" value={provider ? "update" : "create"} />
      {provider?.placeIds.map((id) => (
        <input key={id} type="hidden" name={FIELD.placeBefore} value={id} />
      ))}

      {!provider && (
        <>
          <span id={sideId} className="sr-only">
            {t("form.side")}
          </span>
          <ChoiceGroup
            name={FIELD.side}
            labelledBy={sideId}
            options={(["person", "place"] as const).map((value) => ({
              value,
              label: labelWords({ providerType }, value, words),
            }))}
            value={side}
            // The other side's kinds are different ones: it starts with none.
            onChange={setType}
          />
        </>
      )}

      <Field label={t("form.name")} kind="input" error={issueFor(issues, "name")} required>
        {(control) => (
          <input
            {...control}
            name={FIELD.name}
            maxLength={PROVIDER_LIMITS.name}
            defaultValue={provider?.name ?? draft?.name ?? ""}
            placeholder={t(`form.nameHint.${type}`)}
            autoComplete="off"
          />
        )}
      </Field>

      {provider ? (
        more
      ) : (
        <>
          <input type="hidden" name={FIELD.phoneLabel} value="" />
          <Field label={t("form.phone")} kind="input" error={issueFor(issues, FIRST_PHONE)}>
            {(control) => (
              <input
                {...control}
                name={FIELD.phoneNumber}
                type="tel"
                maxLength={PROVIDER_LIMITS.phoneNumber}
                defaultValue={draft?.phone ?? ""}
                placeholder={t("phones.numberHint")}
                autoComplete="off"
              />
            )}
          </Field>
          <MoreFields
            label={t("form.moreDetails")}
            startOpen={startsOpen}
            refusal={issues.some((i) => i.path !== "name" && i.path !== FIRST_PHONE) ? result : undefined}
          >
            {more}
          </MoreFields>
        </>
      )}

      {general && <Message tone="error">{general}</Message>}

      <FormFooter
        submitLabel={provider ? tCommon("actions.save") : t("form.add")}
        busy={busy}
        cancel={onCancel ? { label: tCommon("kit.cancel"), onCancel } : undefined}
      />
    </fetcher.Form>
  );
  if (provider) return form;
  return (
    <>
      {/* Above the form, as Add medication has it. */}
      <ScanButton
        paste={scanWords("paste.button")}
        pdf={scanWords("paste.buttonPdf")}
        scans={listScan}
        pastes={listScan}
        onClick={() => setScanning(true)}
      >
        {setup ? setupWords("scanFirst.providers") : scanWords("contact.button")}
      </ScanButton>
      {setup && <OrTypeOne scans={listScan} pastes={listScan} />}
      {form}
      {scanning && (
        <Suspense>
          <ContactScan
            providers={providers}
            onScanned={() => {
              setScanning(false);
              // The scan saved its own rows. The form, which they never touched, closes only when empty.
              if (!edited.current) onScanned?.();
            }}
            onCancel={() => setScanning(false)}
          />
        </Suspense>
      )}
    </>
  );
}
