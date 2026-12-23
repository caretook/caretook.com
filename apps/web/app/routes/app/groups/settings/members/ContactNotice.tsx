import type { ContactNoticeAnswer, ContactPhone, SharedField } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";

import { labelWords, members } from "@caretook/data/i18n";
import { sharedField } from "@caretook/data/labels/profiles";
import { useFetcher } from "react-router";
import { Menu, Message } from "~/components/ui";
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
 * On your own card: a quiet line for each detail the group holds for you that
 * differs from your account's, saying your account's (the group's is above
 * it). Its Change menu has three answers: show your account's here, copy the
 * group's to your account, or leave both. Only you see it.
 */
export function ContactNotice({ userId, differences }: { userId: string; differences: ContactDifference[] }) {
  const fetcher = useFetcher<NoticeAnswered>();
  const t = useText(members);
  const words = useWords();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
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
        <div key={field} data-contact-notice={field} className="flex flex-col items-start gap-1.5">
          <p className="text-muted max-w-full text-sm break-words">
            {t("notice.account", { value: asText(account) })}
          </p>
          <Menu
            label={t("notice.changeDetail", { detail: labelWords({ sharedField }, field, words) })}
            variant="outlined"
            size="sm"
            placement="bottom start"
            isDisabled={busy}
            items={choices.map(([choice, label]) => ({
              id: choice,
              label,
              onAction: () => answer({ field, choice, groupValue: group }),
            }))}
          >
            {t("notice.change")}
          </Menu>
        </div>
      ))}
      {result?.ok && result.changed && <Message tone="error">{t("notice.changed")}</Message>}
      {result && !result.ok && <Message tone="error">{result.error}</Message>}
    </>
  );
}
