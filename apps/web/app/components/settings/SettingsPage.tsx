import type { ReactNode } from "react";
import type { ActionResult } from "~/lib/core/api";

import { common, settings } from "@caretook/data/i18n";
import { WifiOff } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useRevalidator } from "react-router";
import { Card, FormFooter, Message, Notice, TITLE_PAGE } from "~/components/ui";
import { feltSave } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";

// The parts every settings subpage (account and group) is made of: the page
// with its heading, its cards, read-only details, and a form's Save row.

/**
 * One subpage: its heading, then `offlineNotice` while the page loaded
 * without a connection. It loads again once the connection is back, as does
 * an `offline` page that gives no notice (its cards say it themselves). `id`
 * names the page as a whole (`data-section`) when it is one part rather than
 * several cards.
 * A `tabbed` page is one of `SettingsTabs`' tabs, which draw the heading: the
 * page is only named by its `title`.
 */
export function SettingsPage({
  id,
  title,
  offlineNotice,
  offline = !!offlineNotice,
  tabbed = false,
  children,
}: {
  id?: string;
  title: string;
  tabbed?: boolean;
  offlineNotice?: string;
  offline?: boolean;
  children: ReactNode;
}) {
  const heading = useId();
  useRevalidateWhenOnline(offline);
  return (
    <section
      aria-label={tabbed ? title : undefined}
      aria-labelledby={tabbed ? undefined : heading}
      data-section={id}
      className="space-y-4"
    >
      {!tabbed && (
        <h1 id={heading} data-page-title="" className={TITLE_PAGE}>
          {title}
        </h1>
      )}
      {offlineNotice && (
        <Notice icon={WifiOff} data-needs-connection="">
          {offlineNotice}
        </Notice>
      )}
      {children}
    </section>
  );
}

/** Back online: load again, so the forms come back. */
export function useRevalidateWhenOnline(offline: boolean) {
  const { revalidate } = useRevalidator();
  useEffect(() => {
    if (!offline) return;
    const retry = () => void revalidate();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [offline, revalidate]);
}

/**
 * A card on a settings page (a `Card`). With a `title` it's a region of its
 * own (a `section` named by its heading, `data-section={id}`, the heading's
 * id `<id>-heading`); without, a plain card.
 */
export function SettingsCard({ id, title, children }: { id?: string; title?: string; children: ReactNode }) {
  return (
    <Card id={id} title={title} headingId={title ? `${id ?? "card"}-heading` : undefined}>
      {children}
    </Card>
  );
}

/** Read-only settings: a list of `Detail`s. */
export function Details({ children }: { children: ReactNode }) {
  return <dl className="space-y-3">{children}</dl>;
}

export function Detail({
  label,
  value,
  empty,
}: {
  label: string;
  value?: string | null;
  /** Said without a value; "Not set" unless given. */
  empty?: string;
}) {
  const t = useText(settings);
  return (
    <div>
      <dt className="text-base-content/70 text-sm">{label}</dt>
      <dd className={value ? "" : "text-base-content/70"}>{value || (empty ?? t("notSet"))}</dd>
    </div>
  );
}

/** A settings form's Save button, then "Saved." (or `savedText`), felt in the phone apps, or what went wrong. */
export function SaveRow({
  busy,
  result,
  savedText,
}: {
  busy: boolean;
  result: ActionResult | undefined;
  savedText?: string;
}) {
  const t = useText(settings);
  const actions = useText(common);
  // Each answer is a new object; one there from the start was felt before.
  const answered = useRef(result);
  const began = useRef<number>(undefined);
  useEffect(() => {
    if (busy) began.current = Date.now();
  }, [busy]);
  useEffect(() => {
    if (answered.current === result) return;
    answered.current = result;
    if (result?.ok) feltSave("row", began.current);
  }, [result]);
  return (
    <FormFooter
      align="start"
      className="pt-1"
      submitLabel={actions("actions.save")}
      busy={busy}
      busyLabel={actions("actions.saving")}
      status={
        <>
          {result?.ok && <Message tone="success">{savedText ?? t("saved.done")}</Message>}
          {result && !result.ok && <Message tone="error">{result.error}</Message>}
        </>
      }
    />
  );
}
