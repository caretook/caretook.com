import type { ContactValues, SharedField } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";

import { careText, members } from "@caretook/data/i18n";
import { CONTACT_LIMITS } from "@caretook/data/schema";
import { useId } from "react";
import { Link, useFetcher } from "react-router";
import { SaveRow } from "~/components/settings";
import { CheckField, Field } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { SHARING_FIELD, sharingOptions } from "~/lib/profiles/memberContact";
import { FOR_USER_FIELD } from "./forUser";

/**
 * On your own row: "What this group sees". A checkbox for each contact
 * detail you've entered on your account (nothing ticked until you choose),
 * a link to Contact details, and how you're related to the recipient. Keyed
 * on the synced choices, so a save that syncs back (or a change on another
 * device) refills it.
 */
export function SharingForm({
  userId,
  contact,
  sharedFields,
  relationship,
  recipientName,
}: {
  /** Whose row it is: the user the page was loaded for. */
  userId: string;
  contact: ContactValues;
  sharedFields: SharedField[];
  relationship: string | null;
  recipientName: string;
}) {
  const t = useText(members);
  const tc = useText(careText);
  const words = useWords();
  const helpId = useId();
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const relationshipError =
    result && !result.ok
      ? result.issues.find((i) => i.path === SHARING_FIELD.relationship)?.message
      : undefined;
  const options = sharingOptions(contact, sharedFields, words);

  return (
    <fetcher.Form
      key={`${sharedFields.join()}|${relationship ?? ""}`}
      method="post"
      noValidate
      className="bg-base-200/50 mt-2 space-y-2 rounded-box p-3"
      data-sharing-form=""
    >
      <input type="hidden" name="intent" value="updateSharing" />
      <input type="hidden" name={FOR_USER_FIELD} value={userId} />
      <fieldset className="fieldset" aria-describedby={helpId}>
        <legend className="fieldset-legend">{t("sharing.legend")}</legend>
        {options.length === 0 ? (
          <p className="text-muted text-sm" data-no-contact="">
            {tc("sharing.noContactYet")}{" "}
            <Link to={appUrls.settings("contact")} className="link">
              {t("sharing.addContact")}
            </Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {options.map((option) => (
              <li key={option.field}>
                <CheckField
                  label={option.label}
                  help={option.preview}
                  name={SHARING_FIELD.share}
                  value={option.field}
                  defaultChecked={option.checked}
                  data-share-field={option.field}
                />
              </li>
            ))}
          </ul>
        )}
        <p id={helpId} className="text-muted text-sm">
          {tc("sharing.help")}{" "}
          {options.length > 0 && (
            <Link to={appUrls.settings("contact")} className="link">
              {t("sharing.editContact")}
            </Link>
          )}
        </p>
      </fieldset>
      <Field
        kind="input"
        label={t("sharing.related", { name: recipientName })}
        help={t("sharing.relatedHelp")}
        error={relationshipError}
      >
        {(control) => (
          <input
            {...control}
            name={SHARING_FIELD.relationship}
            defaultValue={relationship ?? ""}
            maxLength={CONTACT_LIMITS.relationship}
            autoComplete="off"
          />
        )}
      </Field>
      <SaveRow busy={busy} result={result} />
    </fetcher.Form>
  );
}
