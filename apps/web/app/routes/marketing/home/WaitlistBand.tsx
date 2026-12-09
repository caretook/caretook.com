import type { WaitlistBandContent } from "../sections/types";

import { publicForms } from "@caretook/data/i18n";
import { formString } from "~/lib/core/form";
import { useText } from "~/lib/i18n/useText";
import { rpc } from "~/lib/core/rpc";
import { waitlistSource } from "../sections/forms";
import { useSiteLanguage } from "../site/language";
import { PublicFormFrame, SelectField, SubmitButton, TextField, usePublicForm } from "../sections/PublicForm";
import { BAND_ACCENT, CONTAINER, H2, SECTION } from "../sections/look";
import { CTA_ON_ACCENT, CtaLink } from "../sections/Sections";
import { CARING_FOR, HEARD_FROM_MAX, NAME_MAX } from "@caretook/data/domain";

/**
 * Home's waitlist band (`/#waitlist`): the form, and "Have an access code?".
 * A link to it moves focus here (`useHashMotion`), so Tab goes on to the form.
 * The page and any UTM parameters go with the entry as its source.
 */
export function WaitlistBand({ content }: { content: WaitlistBandContent }) {
  const copy = content.form;
  const t = useText(publicForms);
  const form = usePublicForm(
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

  return (
    <section
      id={content.id}
      aria-labelledby={`${content.id}-heading`}
      tabIndex={-1}
      className={`scroll-mt-20 focus:outline-none ${BAND_ACCENT}`}
    >
      <div className={`${CONTAINER} ${SECTION} grid gap-10 md:grid-cols-[2fr_3fr] md:gap-14`}>
        <div>
          <h2 id={`${content.id}-heading`} className={H2}>
            {content.heading}
          </h2>
          <p className="mt-4 text-lg leading-relaxed">{content.body}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {content.actions.map((cta) => (
              <CtaLink key={cta.href} cta={cta} className={CTA_ON_ACCENT} />
            ))}
          </div>
        </div>
        <PublicFormFrame label={content.heading} form={form} thanks={copy.thanks}>
          <TextField
            name="email"
            type="email"
            autoComplete="email"
            required
            copy={copy.email}
            error={form.error("email")}
          />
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
          <SubmitButton sending={form.sending} label={copy.submit} sendingLabel={copy.sending} />
        </PublicFormFrame>
      </div>
    </section>
  );
}
