import { publicForms } from "@caretook/data/i18n";
import { CARING_FOR, HEARD_FROM_MAX, NAME_MAX } from "@caretook/data/domain";
import { useText } from "~/lib/i18n/useText";
import type { RefObject } from "react";
import { useLocation, useNavigate } from "react-router";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { waitlistSource } from "../sections/forms";
import { useSiteLanguage } from "../site/language";
import { PublicFormFrame, SelectField, SubmitButton, TextField, usePublicForm } from "../sections/PublicForm";

function useSignup() {
  return usePublicForm(
    (data, guard) =>
      rpc.public.waitlist.join({
        email: formString(data, "email"),
        firstName: formString(data, "firstName"),
        caringFor: formString(data, "caringFor") as (typeof CARING_FOR)[number] | "",
        heardFrom: formString(data, "heardFrom"),
        source: waitlistSource(window.location.pathname, window.location.search),
        ...guard,
      }),
    useSiteLanguage(),
  );
}

export function WaitlistDialog({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  const words = useSiteLanguage() === "es" ? homeContentEs : homeContent;
  const content = words.waitlist;
  const form = useSignup();
  const location = useLocation();
  const navigate = useNavigate();
  const copy = content.form;
  const t = useText(publicForms);
  return (
    <dialog
      ref={dialog}
      className="beta"
      aria-labelledby="beta-title"
      onClose={() => {
        if (location.hash === "#waitlist")
          void navigate(
            { pathname: location.pathname, search: location.search },
            { replace: true, preventScrollReset: true },
          );
      }}
    >
      <button
        type="button"
        className="dismiss"
        aria-label={words.compact.close}
        onClick={() => dialog.current?.close()}
      >
        ×
      </button>
      <h2 id="beta-title">{words.compact.betaTitle}</h2>
      {!form.sent && <p>{words.compact.betaBody}</p>}
      <div className="signup">
        <PublicFormFrame label={content.heading} form={form} thanks={copy.thanks}>
          <TextField
            name="email"
            type="email"
            autoComplete="email"
            required
            copy={copy.email}
            error={form.error("email")}
          />
          <fieldset>
            <legend>{copy.optional}</legend>
            <TextField
              name="firstName"
              autoComplete="given-name"
              maxLength={NAME_MAX}
              copy={copy.firstName}
              error={form.error("firstName")}
            />
            <SelectField
              name="caringFor"
              copy={copy.caringFor}
              none={copy.caringFor.none}
              options={CARING_FOR.map((value) => ({
                value,
                label: t(`caringFor.${value}`, { lng: form.language }),
              }))}
              error={form.error("caringFor")}
            />
            <TextField
              name="heardFrom"
              maxLength={HEARD_FROM_MAX}
              copy={copy.heardFrom}
              error={form.error("heardFrom")}
            />
          </fieldset>
          <SubmitButton sending={form.sending} label={copy.submit} sendingLabel={copy.sending} />
        </PublicFormFrame>
      </div>
    </dialog>
  );
}
