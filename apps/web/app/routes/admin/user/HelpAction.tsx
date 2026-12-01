import type { ComponentProps, ReactNode } from "react";
import type { ButtonVariant } from "~/components/ui";
import type { AdminActionResult } from "../adminForms";
import type { AccountActionIntent } from "./accountActions";
import type { ActionCopy, HelpIntent } from "./helpActions";

import { STAFF_REASON_MAX } from "@caretook/data/schema";
import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { Button, ConfirmDialog, Field, LINK, Message } from "~/components/ui";
import { TypedConfirmDialog } from "~/components/ui/typed";
import { issueFor } from "../adminForms";
import { adminUrls } from "../adminUrls";
import { HELP_COPY } from "./helpActions";

// One action on an account's page: a button that opens a confirm with a
// required reason, posting to the page's action. The result is announced
// beside the button; a refusal stays in the dialog. Help actions bring their
// own words; the admin actions pass theirs, and any extra values or fields. With
// `typed`, the confirm also waits for that text, and posts it.

type Typed = ComponentProps<typeof TypedConfirmDialog>["typed"] & { name: string };

type Target = { intent: HelpIntent; copy?: undefined } | { intent: AccountActionIntent; copy: ActionCopy };

export function HelpAction({
  intent,
  copy: ownCopy,
  sessionId,
  values,
  disabled = false,
  label,
  variant,
  typed,
  onOpen,
  children,
}: Target & {
  sessionId?: string;
  /** Extra fields to post (the role being given). */
  values?: Record<string, string>;
  disabled?: boolean;
  /** The button's accessible name, when its text needs more ("Sign out Chrome on macOS"). */
  label?: string;
  variant?: ButtonVariant;
  /** A text to type before confirming, posted under its name. */
  typed?: Typed;
  /** The confirm is opening: the caller's own fields start over. */
  onOpen?: () => void;
  /** More in the confirm, above the reason: what it does, or extra fields (posted through `values`). */
  children?: ReactNode;
}) {
  const copy = ownCopy ?? HELP_COPY[intent];
  const fetcher = useFetcher<AdminActionResult>();
  // What the fetcher held when the dialog opened: a newer success closes it,
  // and only a newer refusal shows inside it.
  const [opened, setOpened] = useState<{ before: AdminActionResult | undefined } | null>(null);
  const [reason, setReason] = useState("");
  const busy = fetcher.state !== "idle";
  const result = fetcher.data;
  const fresh = opened !== null && result !== opened.before ? result : undefined;
  const open = opened !== null && !(fresh?.ok && !busy);

  const confirm = (text?: string) =>
    void fetcher.submit(
      {
        ...values,
        intent,
        reason,
        ...(sessionId ? { sessionId } : {}),
        ...(typed && text !== undefined ? { [typed.name]: text } : {}),
      },
      { method: "post" },
    );

  const dialog = {
    open,
    title: copy.title,
    message: copy.message,
    confirmLabel: busy ? "Working…" : copy.confirm,
    confirmDisabled: busy || !reason.trim(),
    busy,
    onClose: () => setOpened(null),
  };
  const fields = (
    <>
      {children}
      <Field
        kind="textarea"
        label="Reason"
        help="Recorded in the audit log."
        error={issueFor(fresh, "reason")}
      >
        {(control) => (
          <textarea
            {...control}
            name="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={STAFF_REASON_MAX}
            rows={2}
            required
          />
        )}
      </Field>
      {fresh && !fresh.ok && !issueFor(fresh, "reason") && (
        <Message tone="error" className="mt-2">
          {fresh.error}
        </Message>
      )}
      {fresh && !fresh.ok && fresh.groups && <RefusedGroups groups={fresh.groups} />}
    </>
  );

  return (
    <div className="inline-flex flex-col items-start gap-1" data-help-action={intent}>
      <Button
        size="sm"
        variant={variant}
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          setOpened({ before: result });
          setReason("");
          onOpen?.();
        }}
      >
        {copy.button}
      </Button>
      {!open && result?.ok && <Message tone="success">{result.message}</Message>}
      {typed ? (
        <TypedConfirmDialog {...dialog} typed={typed} onConfirm={confirm}>
          {fields}
        </TypedConfirmDialog>
      ) : (
        <ConfirmDialog {...dialog} onConfirm={() => confirm()}>
          {fields}
        </ConfirmDialog>
      )}
    </div>
  );
}

/** The care groups in the way of an action, each linking to its page. */
function RefusedGroups({ groups }: { groups: readonly { id: string; name: string }[] }) {
  return (
    <ul className="mt-1 list-disc ps-5 text-sm" data-refused-groups="">
      {groups.map(({ id, name }) => (
        <li key={id}>
          <Link to={adminUrls.group(id)} className={LINK}>
            {name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
