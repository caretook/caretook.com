import type { FormEvent, ReactNode } from "react";

import { useCallback, useRef } from "react";
import { useSubmit } from "react-router";
import { Card, Field, Message, Notice } from "~/components/ui/plain";
// The site's one header and skip link, used here as they are. They stay in the marketing folder, with the
// page list, words and look they read; the layout route (which holds the analytics hook) is never imported.
import { MarketingHeader } from "../marketing/layout/MarketingHeader";
import { SkipLink } from "../marketing/layout/SkipLink";

// The card every signed-out account page sits in (sign-in, reset password,
// verify email). Shared by those routes only, so it lives beside them.

/**
 * One press, one request (B-1): an onSubmit for every account form. It
 * submits through the router itself and drops any further submit until that
 * one has finished. The buttons' `disabled` only lands on the next render,
 * which two quick taps can beat.
 */
export function useSubmitOnce() {
  const submit = useSubmit();
  const pending = useRef(false);
  return useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (pending.current) return;
      pending.current = true;
      const form = event.currentTarget;
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      void submit(submitter instanceof HTMLButtonElement ? submitter : form, { method: "post" }).finally(
        () => {
          pending.current = false;
        },
      );
    },
    [submit],
  );
}

/**
 * The site's header above the card, so a visitor can get back to the site. Web builds only (native has no
 * marketing pages to link to, and drops this code), and not in the installed app: hidden in CSS, so the
 * server-rendered page never flashes it. The wrapper has no box, so the header sticks to the page's top; its
 * text size is the marketing layout's.
 */
function SiteHeader() {
  if (import.meta.env.BUILD_TARGET === "native") return null;
  return (
    <div className="contents text-lg [@media(display-mode:standalone)]:hidden" data-site-header>
      <SkipLink />
      <MarketingHeader />
    </div>
  );
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-8 focus:outline-none"
      >
        <Card className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {children}
        </Card>
      </main>
    </div>
  );
}

/** An email field (the same on every account form). */
export function EmailField({ defaultValue }: { defaultValue?: string }) {
  return (
    <Field kind="input" label="Email" required>
      {(control) => (
        <input
          {...control}
          type="email"
          name="email"
          autoComplete="email"
          defaultValue={defaultValue}
          required
        />
      )}
    </Field>
  );
}

/** A polite announcement ("Check your email…"). */
export function StatusMessage({ children }: { children: ReactNode }) {
  return <Notice>{children}</Notice>;
}

/** A form error, announced at once. */
export function ErrorMessage({ children }: { children: ReactNode }) {
  return <Message tone="error">{children}</Message>;
}
