import type { NewProviderDraft, ProviderType } from "@caretook/data/schema";
import type { ActionResult, CreateResult, FieldIssue } from "~/lib/core/api";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { common, labelWords, providerParts, providerShell } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { PhoneFields } from "~/components/contact";
import { HeldTags } from "~/components/tags";
import {
  Button,
  CheckField,
  ChoiceGroup,
  Field,
  FormFooter,
  FormTabs,
  Message,
  revealField,
} from "~/components/ui";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { PHONE_LABELS } from "~/lib/providers/contactActions";
import { specialtySuggestions } from "~/lib/providers/specialties";
import { FIELD, hasPractice, PROVIDER_TYPE_CHOICES } from "~/lib/providers/providerFormData";
import { ProviderTypeIcon } from "./ProviderTypeIcon";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/**
 * Add or edit a provider. Posts to the clientAction of the route it's on
 * (a provider sheet's, the setup page's), which writes on the device; the shared Zod schema's messages show on the
 * fields. `practices` are the group's practices and pharmacies a clinician
 * (or another contact) can work at.
 */
export function ProviderForm({
  provider,
  initialType = "clinician",
  practices,
  draft,
  onDone,
  onCancel,
  onDelete,
}: {
  /** Editing this provider; omit to add one. */
  provider?: LocalProvider;
  /** Adding: what the fields start with (quick entry's "add provider Dr Kim cardiology 555-0100"). */
  draft?: Pick<NewProviderDraft, "name" | "specialty" | "practiceId" | "phone" | "address"> | null;
  initialType?: ProviderType;
  practices: LocalProvider[];
  /** After a save; adding one passes the new provider's id. The form itself never navigates. */
  onDone: (id?: string) => void;
  /** Omit for no Cancel (the setup page's form stays on its page). */
  onCancel?: () => void;
  /** Editing: asks to delete the provider. */
  onDelete?: () => void;
}) {
  const t = useText(providerParts);
  const shell = useText(providerShell);
  const tCommon = useText(common);
  const words = useWords();
  const fetcher = useFetcher<ActionResult | CreateResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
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
    // On another tab, it switches there: a frame later, as FormTabs can't switch
    // synchronously from inside an effect (its flushSync is a no-op here).
    else requestAnimationFrame(() => revealField(formRef.current));
  }, [fetcher.state, fetcher.data, onDone]);

  const choices = practices.filter((p) => p.id !== provider?.id);
  // A practice that's gone (deleted since) still shows, so saving doesn't drop it unasked.
  const currentPractice = provider?.practiceId ?? draft?.practiceId ?? "";
  const missingPractice = !!currentPractice && !choices.some((p) => p.id === currentPractice);
  const general = result && !result.ok && issues.length === 0 ? result.error : undefined;
  // More is marked when it holds a value the provider (or a quick-entry draft) brought.
  const moreHasContent = !!(
    provider?.email ||
    provider?.address ||
    provider?.website ||
    provider?.isPrimary ||
    provider?.status === "past" ||
    draft?.address
  );

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce()}
      data-provider-form
    >
      <input type="hidden" name="intent" value={provider ? "update" : "create"} />

      <FormTabs
        label={t("form.sections")}
        tabs={[
          {
            id: "essentials",
            label: t("form.essentials"),
            panel: (
              <div className="space-y-1">
                <ChoiceGroup
                  name={FIELD.type}
                  label={t("form.type")}
                  options={PROVIDER_TYPE_CHOICES.map((value) => ({
                    value,
                    label: labelWords({ providerType }, value, words),
                    icon: <ProviderTypeIcon decorative type={value} className="size-6" />,
                  }))}
                  layout="grid"
                  value={type}
                  onChange={setType}
                  error={issueFor(issues, "type")}
                  required
                />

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

                <Field label={t(`form.specialty.${type}`)} kind="input" error={issueFor(issues, "specialty")}>
                  {(control) => (
                    <input
                      {...control}
                      name={FIELD.specialty}
                      maxLength={PROVIDER_LIMITS.specialty}
                      defaultValue={provider?.specialty ?? draft?.specialty ?? ""}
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

                {hasPractice(type) && (
                  <Field label={t("form.practice")} kind="select" error={issueFor(issues, "practiceId")}>
                    {(control) => (
                      <select {...control} name={FIELD.practiceId} defaultValue={currentPractice}>
                        <option value="">{t("form.practiceNone")}</option>
                        {choices.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.type === "pharmacy" ? t("form.practicePharmacy", { name: p.name }) : p.name}
                          </option>
                        ))}
                        {missingPractice && (
                          <option value={currentPractice}>{t("form.practiceRemoved")}</option>
                        )}
                      </select>
                    )}
                  </Field>
                )}

                <PhoneFields
                  initial={
                    provider?.phones ?? (draft?.phone ? [{ label: "", number: draft.phone }] : undefined)
                  }
                  issues={issues}
                  labelOptions={PHONE_LABELS}
                />
              </div>
            ),
          },
          {
            id: "more",
            label: t("form.more"),
            hasContent: moreHasContent,
            panel: (
              <div className="space-y-1">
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
              </div>
            ),
          },
        ]}
      />

      {!provider && <HeldTags target="provider" />}

      {general && <Message tone="error">{general}</Message>}

      {/* The footer has its own top padding, so Delete lines up with its buttons from the bottom. */}
      <div className="flex flex-wrap items-end gap-2">
        {onDelete && (
          <Button variant="dangerQuiet" onClick={onDelete}>
            {t("form.delete")}
          </Button>
        )}
        <FormFooter
          className="ms-auto"
          submitLabel={provider ? tCommon("actions.save") : t("form.add")}
          busy={busy}
          cancel={onCancel ? { label: tCommon("kit.cancel"), onCancel } : undefined}
        />
      </div>
    </fetcher.Form>
  );
}
