import type { ReactNode } from "react";

import { auth } from "@caretook/data/i18n";
import { LanguagePicker } from "~/components/i18n/LanguagePicker";
import { Card, Field, Message, Notice } from "~/components/ui/plain";
import { chooseLanguage } from "~/lib/i18n/chooseLanguage";
import { useLanguage, useText } from "~/lib/i18n/useText";
// The site's one header and skip link, used here as they are. They stay in the marketing folder, with the
// page list, words and look they read; the layout route (which holds the analytics hook) is never imported.
import { MarketingHeader } from "../marketing/layout/MarketingHeader";
import { SkipLink } from "../marketing/layout/SkipLink";
import { useState } from "react";
import type { Language } from "@caretook/data/language";
import { common } from "@caretook/data/i18n";

// The card every signed-out account page sits in (sign-in, reset password,
// verify email). Shared by those routes only, so it lives beside them.

/**
 * The site's header above the card, so a visitor can get back to the site. Web builds only (native has no
 * marketing pages to link to, and drops this code), and not in the installed app: hidden in CSS, so the
 * server-rendered page never flashes it. The wrapper has no box, so the header sticks to the page's top; its
 * text size is the marketing layout's.
 */
function SiteHeader({ waitlist }: { waitlist: boolean }) {
  if (import.meta.env.BUILD_TARGET === "native") return null;
  return (
    <div
      className="contents text-lg [@media(display-mode:standalone)]:hidden [[data-native-app]_&]:hidden"
      data-site-header
    >
      <SkipLink />
      <MarketingHeader waitlist={waitlist} quiet />
    </div>
  );
}

/** An app whose name and logo the card carries. */
export type AuthCardApp = { slug: string; name: string; hasLogo: boolean };

export function AuthCard({
  title,
  app,
  children,
  pickLanguage = chooseLanguage,
  waitlist = false,
  framed = false,
}: {
  title: string;
  /** The app signing in: its logo and name above the form, and a line that this is a Caretook account. */
  app?: AuthCardApp;
  children: ReactNode;
  /** Applies a chosen language (tests pass their own). */
  pickLanguage?: typeof chooseLanguage;
  /** Shows the header's Ask to join button (off: these pages are for people already joining). */
  waitlist?: boolean;
  /**
   * Already inside the site's frame (header, `main`): only the card, with none of its own, and no language
   * picker, as the site's words follow its address.
   */
  framed?: boolean;
}) {
  const language = useLanguage();
  const t = useText(common);
  const tAuth = useText(auth);
  const [failed, setFailed] = useState(false);
  const choose = async (next: Language) => {
    setFailed(false);
    if ((await pickLanguage(next)) === "failed") setFailed(true);
  };
  const card = (
    <Card className="w-full max-w-sm">
      {app && (
        <div className="flex items-center gap-3" data-app-brand>
          {app.hasLogo && (
            <img
              src={`/accounts/${encodeURIComponent(app.slug)}/logo`}
              alt={app.name}
              className="size-12 rounded object-contain"
            />
          )}
          <p className="text-xl font-semibold">{app.name}</p>
        </div>
      )}
      <h1 className="text-2xl font-semibold">{title}</h1>
      {app && <p className="text-sm opacity-80">{tAuth("appBrand.account")}</p>}
      {children}
      {!framed && <LanguagePicker className="mt-2" value={language} onChange={(next) => void choose(next)} />}
      {failed && <ErrorMessage>{t("language.failed")}</ErrorMessage>}
    </Card>
  );
  if (framed) return <div className="flex justify-center px-4 py-8">{card}</div>;
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader waitlist={waitlist} />
      <main
        id="main"
        tabIndex={-1}
        // From the top, so the title stays put as the card's height changes; clear of the notch with no header.
        className="flex flex-1 items-start justify-center px-4 pt-[calc(2rem+env(safe-area-inset-top,0px))] pb-8 focus:outline-none"
      >
        {card}
      </main>
    </div>
  );
}

/** An email field (the same on every account form). */
export function EmailField({
  defaultValue,
  autoComplete = "email",
}: {
  defaultValue?: string;
  /** `username webauthn` where the box also offers this device's passkeys (sign-in). */
  autoComplete?: string;
}) {
  const t = useText(auth);
  return (
    <Field kind="input" label={t("signIn.email")} required>
      {(control) => (
        <input
          {...control}
          type="email"
          name="email"
          autoComplete={autoComplete}
          defaultValue={defaultValue}
          required
        />
      )}
    </Field>
  );
}

/** A polite announcement ("Check your email…"). A long address in it wraps inside the card. */
export function StatusMessage({ children }: { children: ReactNode }) {
  return (
    <Notice>
      <span className="wrap-anywhere">{children}</span>
    </Notice>
  );
}

/** A form error, announced at once. */
export function ErrorMessage({ children }: { children: ReactNode }) {
  return <Message tone="error">{children}</Message>;
}
