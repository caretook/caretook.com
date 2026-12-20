import type { ContactNoticeAnswer, ContactPhone, SharedField } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";

import { labelWords, members } from "@caretook/data/i18n";
import { sharedField } from "@caretook/data/labels/profiles";
import { useFetcher } from "react-router";
import { Button, Message, Notice } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { oneLine } from "~/lib/profiles/memberContact";
import { FOR_USER_FIELD } from "./forUser";

type Value = ContactPhone[] | string;
/** A detail someone else set for you in this group that differs from your account's (`me.contactNotices`). */
export type ContactDifference = { field: SharedField; group: Value; account: Value };

const asText = (value: Value) =>
  typeof value === "string" ? oneLine(value) : value.map((phone) => phone.number.trim()).join(", ");

/** An answer's result; `changed`: it was to a value changed since, so nothing was done, and the page loads the new one. */
export type NoticeAnswered = ActionResult & { changed?: true };

/** The form field an answer is posted in, as JSON. */
export const NOTICE_FIELD = "answer";

/**
 * On your own card: each detail someone else set for this group that differs
 * from your account's, with both and three answers: show your account's here,
 * copy the group's to your account, or leave both. Only you see it.
 */
export function ContactNotice({ userId, differences }: { userId: string; differences: ContactDifference[] }) {
  const fetcher = useFetcher<NoticeAnswered>();
  const t = useText(members);
  const words = useWords();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const sent = fetcher.formData?.get(NOTICE_FIELD);
  const answer = (value: ContactNoticeAnswer) =>
    void fetcher.submit(
      { intent: "answerNotice", [NOTICE_FIELD]: JSON.stringify(value), [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  const choices = [
    ["account", t("notice.useAccount")],
    ["copy", t("notice.copy")],
    ["leave", t("notice.leave")],
  ] as const;

  return (
    <>
      {differences.map(({ field, group, account }) => (
        <Notice key={field} data-contact-notice={field} className="mt-2">
          <p className="font-medium">
            {t("notice.title", { detail: labelWords({ sharedField }, field, words) })}
          </p>
          <dl className="my-1 break-words">
            <div>
              <dt className="inline">{t("notice.group")}</dt> <dd className="inline">{asText(group)}</dd>
            </div>
            <div>
              <dt className="inline">{t("notice.account")}</dt> <dd className="inline">{asText(account)}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            {choices.map(([choice, label]) => {
              const value: ContactNoticeAnswer = { field, choice, groupValue: group };
              return (
                <Button
                  key={choice}
                  size="sm"
                  disabled={busy}
                  busy={busy && sent === JSON.stringify(value)}
                  onClick={() => answer(value)}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        </Notice>
      ))}
      {result?.ok && result.changed && <Message tone="error">{t("notice.changed")}</Message>}
      {result && !result.ok && <Message tone="error">{result.error}</Message>}
    </>
  );
}
