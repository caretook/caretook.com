import type { Route } from "./+types/route";
import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { ProfileSaved } from "~/lib/profiles/profileSave";
import type { RecipientLocation } from "~/lib/profiles/recipientHome.sync";

import { canEditRecipient, guessTimeZone, HOME_LIMITS, sameState } from "@caretook/data/domain";
import { groupSettings, profilePages } from "@caretook/data/i18n";
import { optionalTextZSchema } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { redirect, useFetcher } from "react-router";
import { Field, Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { feltSave } from "~/lib/core/savedTap";
import { editUndoGuard, sameValue } from "~/lib/app-shell/editUndo";
import { getGroup } from "~/lib/app-shell/group";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { loadHomeAddressRows } from "~/lib/profiles/homeAddress.sync";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { toRecipientLocation, waitForRecipientLocation } from "~/lib/profiles/recipientHome.sync";
import { parseRecipientTimeZone, timeZoneLabel, timeZoneOptions } from "../../settings/groupSettings";
import { openedField } from "../basicsFormData";
import { useCloseProfileSheet } from "../profileSheet";
import { recordProfileEdit } from "../profileUndo";
import { SheetButtons } from "../SheetButtons";

// Shared by web + native. `…/profile/location`: the sheet over the profile
// where writers edit where the recipient lives: the street, City, State, ZIP
// and the time zone there. It starts from the device's copy, and saves online through
// `careGroup.saveRecipientHome`, only what was changed. A viewer, or a group
// with no recipient, lands on the profile. A save offers Undo (`recordProfileEdit`).

/** What a save sends: the changed fields. A zone is replaced, never cleared. */
type LocationChange = Partial<Omit<RecipientLocation, "timeZone">> & { timeZone?: string };

const PLACE_FIELDS = ["street", "city", "state", "zip"] as const;
const FIELDS = [...PLACE_FIELDS, "timeZone"] as const;

/** The submitted form's changes from what it opened with, or an error on each field that's wrong. */
const parseLocation = (
  form: FormData,
): { ok: true; data: LocationChange } | Extract<ActionResult, { ok: false }> => {
  const t = textOf(profilePages);
  const data: LocationChange = {};
  const issues: FieldIssue[] = [];
  for (const field of PLACE_FIELDS) {
    const max = HOME_LIMITS[field];
    const parsed = optionalTextZSchema(max).safeParse(formString(form, field));
    if (!parsed.success) issues.push({ path: field, message: t("errors.tooLong", { max }) });
    else data[field] = parsed.data;
  }
  const zone = parseRecipientTimeZone({ timeZone: formString(form, "timeZone") });
  if (zone.ok) Object.assign(data, zone.data);
  else issues.push(...zone.issues);
  if (issues.length) return { ok: false, error: t("errors.check"), issues };
  // A field another member changed while the sheet was open, and this writer left alone, isn't sent back over theirs.
  const changed = Object.entries(data).filter(
    ([field, value]) => !sameValue(value, formString(form, openedField(field))),
  );
  return { ok: true, data: Object.fromEntries(changed) };
};

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  if (!canEditRecipient(group.role, "identity") || !group.recipient)
    throw redirect(appUrls.profile(group.id));
  const [address] = await loadHomeAddressRows(db, group.id);
  return { userId: user.id, location: toRecipientLocation(group.recipient, address) };
}

export async function clientAction({
  request,
  params: { groupId },
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  const { recipient } = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  // Saved as the user the form was shown to, not the session's: its check may have found someone else since.
  const forUser = formString(form, FOR_USER_FIELD);
  const parsed = parseLocation(form);
  if (!parsed.ok) return parsed;
  const change = parsed.data;
  if (!Object.keys(change).length) return { ok: true };
  const save = (fields: LocationChange) =>
    rpc.careGroup.saveRecipientHome({ groupId, ...fields }, { context: { forUser } });
  const undoable = editUndoGuard(forUser);
  // What an Undo puts back: read before the save syncs over it.
  const [address] = await loadHomeAddressRows(db, groupId);
  try {
    await save(change);
  } catch (e) {
    return failedProfileSave(e, forUser);
  }
  // The page reads the device's copy: wait for the change to sync back, so it shows when the sheet closes.
  await waitForRecipientLocation(db, groupId, change);
  if (recipient) {
    const before = toRecipientLocation(recipient, address);
    const { timeZone, ...place } = change;
    await recordProfileEdit<LocationChange>({
      db,
      groupId,
      key: `care_recipient_home:${recipient.id}`,
      before,
      // A first zone has nothing to go back to: a zone can't be cleared.
      after: before.timeZone && timeZone ? { ...place, timeZone } : place,
      write: save,
      undoable,
    });
  }
  // A first time zone alone has no Undo, so nothing else felt it.
  feltSave("form");
  return { ok: true };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function LocationSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const t = useText(profilePages);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("edit.location")}>
      <LocationForm key={loaderData.userId} location={loaderData.location} onClose={close} />
    </Sheet>
  );
}

/**
 * The street, City, State, ZIP and the time zone. A US state fills in its main zone; the zone
 * stays a choice. A save closes the sheet, and an error shows on its field,
 * which takes focus.
 */
function LocationForm({ location, onClose }: { location: RecipientLocation; onClose: () => void }) {
  const t = useText(profilePages);
  const settings = useText(groupSettings);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const formRef = useRef<HTMLFormElement>(null);
  // As the form opened, kept as the copy changes underneath, so a save sends only what was edited.
  const [opened] = useState(location);
  const [state, setState] = useState(opened.state ?? "");
  // The zone last chosen (as saved, or by hand) and the state it was chosen for. It holds for that state, however
  // it is spelled, and for any that names no zone, so a name whose first letters are another state's code
  // ("Alberta") leaves it be.
  const [chosen, setChosen] = useState({ zone: opened.timeZone ?? "", state });
  const zone = sameState(state, chosen.state) ? chosen.zone : (guessTimeZone(state) ?? chosen.zone);

  useEffect(() => {
    if (!result) return;
    if (result.ok) onClose();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result, onClose]);

  const error = (field: keyof RecipientLocation) =>
    result && !result.ok ? result.issues.find((issue) => issue.path === field)?.message : undefined;

  return (
    <fetcher.Form method="post" noValidate className="space-y-1" ref={formRef} data-location-form="">
      {/* `maxLength` is a little over the limit, so a pasted long text gets the field's message, not a silent cut. */}
      <Field kind="textarea" label={t("location.street")} error={error("street")}>
        {(control) => (
          <textarea
            {...control}
            name="street"
            rows={2}
            defaultValue={opened.street ?? ""}
            maxLength={HOME_LIMITS.street + 20}
            autoComplete="off"
          />
        )}
      </Field>
      <Field kind="input" label={t("location.city")} error={error("city")}>
        {(control) => (
          <input
            {...control}
            name="city"
            defaultValue={opened.city ?? ""}
            maxLength={HOME_LIMITS.city + 20}
            autoComplete="off"
          />
        )}
      </Field>
      {/* State and ZIP share a row, as a form's short pairs do (Strength and Dose, a condition's year and month). */}
      <div className="grid grid-cols-2 gap-3" data-state-zip="">
        <Field kind="input" label={t("location.state")} error={error("state")}>
          {(control) => (
            <input
              {...control}
              name="state"
              value={state}
              onChange={(e) => setState(e.target.value)}
              maxLength={HOME_LIMITS.state + 20}
              autoComplete="off"
            />
          )}
        </Field>
        <Field kind="input" label={t("location.zip")} error={error("zip")}>
          {(control) => (
            <input
              {...control}
              name="zip"
              defaultValue={opened.zip ?? ""}
              maxLength={HOME_LIMITS.zip + 20}
              autoComplete="off"
            />
          )}
        </Field>
      </div>
      <Field
        kind="select"
        label={t("location.timeZone")}
        help={settings("details.recipient.timeZoneHelp")}
        error={error("timeZone")}
      >
        {(control) => (
          <select
            {...control}
            name="timeZone"
            value={zone}
            onChange={(e) => setChosen({ zone: e.target.value, state })}
          >
            {!zone && <option value="">{t("basicsForm.notSet")}</option>}
            {/* The zone shown is always offered: the browser's list names some zones another way. */}
            {timeZoneOptions(zone, Intl.DateTimeFormat().resolvedOptions().timeZone).map((option) => (
              <option key={option} value={option}>
                {timeZoneLabel(option)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {FIELDS.map((field) => (
        <input key={field} type="hidden" name={openedField(field)} value={opened[field] ?? ""} />
      ))}
      <SheetButtons busy={busy} result={result} onCancel={onClose} />
    </fetcher.Form>
  );
}
