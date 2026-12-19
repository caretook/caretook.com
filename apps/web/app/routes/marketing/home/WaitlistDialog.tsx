import type { Language } from "@caretook/data/language";
import type { WaitlistDialogContent } from "../sections/types";

import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { NavigationType, useLocation, useNavigate, useNavigationType } from "react-router";
import { CARING_FOR, HEARD_FROM_MAX, NAME_MAX } from "@caretook/data/domain";
import { publicForms } from "@caretook/data/i18n";
import { IconButton, useShowModal } from "~/components/ui/plain";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { useText } from "~/lib/i18n/useText";
import { waitlistSource } from "../sections/forms";
import { PublicFormFrame, SelectField, SubmitButton, TextField, usePublicForm } from "../sections/PublicForm";
import { useSiteLanguage } from "../site/language";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

const CONTENT: Record<Language, WaitlistDialogContent> = {
  en: homeContent.waitlist,
  es: homeContentEs.waitlist,
};

const HASH = `#${homeContent.waitlist.id}`;

/**
 * On a phone the dialog is the whole screen, inside the safe areas, spaced so
 * the form fits with Safari's bars showing; a shorter one scrolls inside it.
 * From `sm` it's a centred box, tighter on a short screen.
 */
const BOX =
  "max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:pt-[max(0.625rem,env(safe-area-inset-top))] max-sm:pr-[max(1.25rem,env(safe-area-inset-right))] max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:w-[calc(100%-2rem)] sm:max-w-[29rem] sm:max-h-[90dvh] sm:rounded-[1.6rem] sm:p-[clamp(1.25rem,5vw,2rem)] sm:[@media(max-height:720px)]:max-h-[calc(100dvh-1.5rem)] sm:[@media(max-height:720px)]:p-4";
const CLOSE =
  "absolute end-2.5 top-2.5 size-11 rounded-full max-sm:end-[max(0.625rem,env(safe-area-inset-right))] max-sm:top-[max(0.625rem,env(safe-area-inset-top))]";
/** On a phone, a row as tall as the close button and level with it, so the text below clears it. */
const TITLE =
  "pe-8 text-[1.75rem] leading-[1.15] font-[650] tracking-[-0.03em] max-sm:grid max-sm:min-h-11 max-sm:items-center max-sm:pe-12 max-sm:text-[1.32rem] [@media(max-height:720px)]:text-[1.32rem]";
/** The fields and the button, a little taller than the kit's. */
const FORM =
  "mt-4 [&_:is(.input,.select)]:h-[2.8rem] [@media(max-height:720px),(max-width:360px)]:[&_:is(form,form>fieldset)]:gap-1.5 [&_[type=submit]]:h-[3.2rem]";

/**
 * Whether the address asks for the waitlist (`/#waitlist`), and the way to
 * take that out of it: the same page and query with no hash, in place of the
 * entry, with no scroll. Arriving from another page starts at the top, as any
 * new page does: `ScrollRestoration` finds the hash's element and leaves the
 * page alone, at the last page's scroll.
 */
function useWaitlistAddress() {
  const location = useLocation();
  const type = useNavigationType();
  const navigate = useNavigate();
  const asked = location.hash === HASH;
  const lastPath = useRef<string>(null);

  useLayoutEffect(() => {
    const moved = lastPath.current !== location.pathname;
    lastPath.current = location.pathname;
    if (asked && moved && type !== NavigationType.Pop) window.scrollTo(0, 0);
  }, [asked, location.pathname, type]);

  const clear = () => {
    if (!asked) return;
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, preventScrollReset: true },
    );
  };
  return { asked, clear };
}

/**
 * The waitlist: a modal dialog in the marketing frame, open while the address
 * carries `#waitlist`; closing it (the button, Escape) takes the hash away.
 * It's there, closed, on every page from the load, so the form's time on the
 * page counts from then, and once sent it keeps its thanks. The entry's
 * source is the page it was opened on, with any UTM parameters.
 *
 * The id is the box's, never the `modal` element's: daisyUI also shows a
 * `modal` that is the address's `:target`, and taking the hash away without a
 * real navigation leaves `:target` as it was, so it would stay on screen.
 */
export function WaitlistDialog({
  openedHere,
  onClosed,
}: {
  /** A waitlist link opened it on this page (its own state, beside the address's). */
  openedHere: boolean;
  onClosed: () => void;
}) {
  const language = useSiteLanguage();
  const content = CONTENT[language];
  const copy = content.form;
  const t = useText(publicForms);
  const ref = useRef<HTMLDialogElement>(null);
  const { asked, clear } = useWaitlistAddress();
  const open = asked || openedHere;
  const ownClose = useShowModal(ref, open);
  const location = useLocation();
  const form = usePublicForm(
    (data, guard) =>
      rpc.public.waitlist.join({
        email: formString(data, "email"),
        firstName: formString(data, "firstName"),
        caringFor: formString(data, "caringFor") as (typeof CARING_FOR)[number] | "",
        heardFrom: formString(data, "heardFrom"),
        source: waitlistSource(location.pathname, location.search),
        language,
        ...guard,
      }),
    language,
  );
  const headingId = `${content.id}-heading`;

  return (
    <dialog
      ref={ref}
      className="modal open:backdrop-blur-xs"
      aria-labelledby={headingId}
      onClose={() => {
        if (ownClose() && open) return;
        onClosed();
        clear();
      }}
    >
      <div id={content.id} className={`modal-box ${BOX}`}>
        <IconButton
          label={content.close}
          icon={X}
          size="md"
          className={CLOSE}
          onPress={() => ref.current?.close()}
        />
        <h2 id={headingId} className={TITLE}>
          {content.heading}
        </h2>
        {!form.sent && <p className="mt-2 text-base leading-relaxed">{content.body}</p>}
        <div className={FORM}>
          <PublicFormFrame bare label={copy.submit} form={form} thanks={copy.thanks}>
            <TextField
              name="email"
              type="email"
              autoComplete="email"
              required
              copy={copy.email}
              error={form.error("email")}
            />
            <fieldset className="grid min-w-0 gap-2.5 border-t border-base-300">
              <legend className="mb-1.5 pe-3 text-sm font-semibold text-primary-ink">{copy.optional}</legend>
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
            <SubmitButton block sending={form.sending} label={copy.submit} sendingLabel={copy.sending} />
          </PublicFormFrame>
        </div>
      </div>
    </dialog>
  );
}
