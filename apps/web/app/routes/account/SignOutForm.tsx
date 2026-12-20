import type { FormEvent } from "react";
import type { ButtonSize, ButtonVariant } from "~/components/ui/plain";

import { useLayoutEffect, useRef, useState } from "react";
import { Form, useNavigation, useSubmit } from "react-router";
import { SignOutDialog } from "~/components/shell/SignOutDialog";
import { Button } from "~/components/ui/plain";
import { localCopyFate } from "~/lib/auth/localCopyRules";
import { withTimeout } from "~/lib/auth/sessionRules";
import { useOnce } from "~/lib/auth/useOnce";

/** How long a press waits for the count before asking without it. */
const COUNT_WAIT_MS = 5_000;

/** How much signing `userId` out would lose; null when it can't be told (the code or the copy won't open in time). */
const countUnsent = (userId: string | null): Promise<number | null> =>
  withTimeout(
    // Loaded at the press: these pages are light, and the count brings the local database.
    import("~/lib/auth/unsentOnDevice").then((m) => m.unsentOnDevice(userId)),
    COUNT_WAIT_MS,
    () => null,
  ).catch((e: unknown) => {
    console.error("Couldn't count the changes waiting on this device", e);
    return null;
  });

/**
 * Sign out on a page outside /app (an invite, an app's invite, the terms): it
 * wipes the device's copy as the app's does, so with changes waiting there, or
 * when they can't be counted, it asks first with the app's own dialog. It
 * names whom the page was shown to, so it never ends a later session, and
 * says where to go next.
 */
export function SignOutForm({
  userId,
  redirectTo,
  label,
  busyLabel,
  disabled,
  className,
  ...look
}: {
  /** Whom the page was shown to; left out when it doesn't know. */
  userId?: string | null;
  redirectTo: string;
  label: string;
  busyLabel: string;
  disabled?: boolean;
  className?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
}) {
  const submit = useSubmit();
  const navigation = useNavigation();
  const once = useOnce();
  const form = useRef<HTMLFormElement>(null);
  const [counting, setCounting] = useState(false);
  const [asking, setAsking] = useState(false);
  const [unsent, setUnsent] = useState<number | null>(0);
  // The page may be left, or its other form sent, while the count runs: then nobody is signed out,
  // not even once that form has its answer and the page is idle again (an answer at once never shows as busy).
  const moved = useRef(false);
  useLayoutEffect(() => {
    if (navigation.state !== "idle") moved.current = true;
    return () => {
      moved.current = true;
    };
  }, [navigation.state]);

  const signOut = () => submit(form.current, { method: "post" });
  const start = async () => {
    moved.current = false;
    const otherSent = (event: Event) => {
      if (event.target !== form.current) moved.current = true;
    };
    document.addEventListener("submit", otherSent, true);
    setCounting(true);
    const waiting = await countUnsent(userId || null);
    setCounting(false);
    document.removeEventListener("submit", otherSent, true);
    if (moved.current) return;
    if (waiting !== null && localCopyFate({ reason: "signOut", waiting }) !== "ask") return signOut();
    setUnsent(waiting);
    setAsking(true);
  };
  return (
    <>
      <Form
        ref={form}
        method="post"
        action="/sign-out"
        className={className}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void once(start);
        }}
      >
        <input type="hidden" name="userId" value={userId ?? ""} />
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Button
          type="submit"
          {...look}
          busy={counting || navigation.formAction === "/sign-out"}
          busyLabel={busyLabel}
          disabled={disabled || navigation.state !== "idle"}
        >
          {label}
        </Button>
      </Form>
      <SignOutDialog
        open={asking}
        waiting={unsent}
        onConfirm={() => {
          setAsking(false);
          void once(signOut);
        }}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
