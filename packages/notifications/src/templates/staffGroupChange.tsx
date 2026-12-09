import type { Words } from "@caretook/data/i18n";

import { labelWords } from "@caretook/data/i18n";
import { emails } from "@caretook/data/i18n/server";
import { roleInProse } from "@caretook/data/labels/roles";
import { GROUP_ROLE_NAMES } from "@caretook/data/permissions";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// Caretook staff changed a care group's members from /admin (invited an
// owner, made a member an owner, changed a role or removed someone;
// B-331): to every owner of the group, queued in
// the change's transaction. It names the group (as its members see it), the
// member and the roles, never the staff member and no health details, and
// gives the support address to ask about it.

const roleZ = z.enum(GROUP_ROLE_NAMES);
const nameZ = z.string().trim().min(1).max(254);

const changeZ = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ownerInvited"), email: z.email().max(254) }),
  z.object({ kind: z.literal("madeOwner"), memberName: nameZ, from: roleZ }),
  z.object({ kind: z.literal("roleChanged"), memberName: nameZ, from: roleZ, to: roleZ }),
  z.object({ kind: z.literal("removed"), memberName: nameZ, from: roleZ }),
]);

/** One sentence saying what changed. */
const whatChanged = (change: z.output<typeof changeZ>, group: string, words: Words) => {
  const t = words.of(emails);
  const role = (value: z.output<typeof roleZ>) => labelWords({ roleInProse }, value, words);
  switch (change.kind) {
    case "ownerInvited":
      return t("staffGroupChange.ownerInvited", { email: change.email, group });
    case "madeOwner":
      return t("staffGroupChange.madeOwner", { member: change.memberName, group, from: role(change.from) });
    case "roleChanged":
      return t("staffGroupChange.roleChanged", {
        member: change.memberName,
        group,
        from: role(change.from),
        to: role(change.to),
      });
    case "removed":
      return t("staffGroupChange.removed", { member: change.memberName, group, from: role(change.from) });
  }
};

export const staffGroupChange = defineNotification({
  name: "staffGroupChange",
  data: z.object({
    groupId: z.uuid(),
    groupName: z.string().trim().min(1).max(200),
    change: changeZ,
    /** Where to ask about it (the team's support address). */
    supportEmail: z.email().max(254),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const names = { group: data.groupName };
    return {
      subject: t("staffGroupChange.subject", names),
      react: (
        <EmailLayout language={language} preview={t("staffGroupChange.preview", names)}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{whatChanged(data.change, data.groupName, words)}</Paragraph>
          <ButtonLink href={link(`/app/groups/${data.groupId}/settings/members`)}>
            {t("staffGroupChange.button")}
          </ButtonLink>
          <Muted>{t("staffGroupChange.footer", { support: data.supportEmail })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
