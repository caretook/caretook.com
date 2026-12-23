import type { Provider } from "@caretook/data";
import type { ToolContext } from "../registry";

import { careGroupMemberService, emergencyOrder, isError, providerService } from "@caretook/data";
import { relationshipOf } from "@caretook/data/domain";
import { ENGLISH, labelWords } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { asMember, eq } from "./shared";

// The group's emergency list as every member of it may read it, for the
// emergency and outside contact tools. Its people carry phones: a tool gives
// only whether there is one.

/** The members, and the list in order: members, and the saved people who aren't one, whole. */
export const loadEmergencyList = async (ctx: ToolContext) => {
  const members = await careGroupMemberService.list(asMember(ctx), {
    filter: { groupId: eq(ctx.groupId) },
    paginate: { page: 1, limit: 100 },
  });
  if (isError(members)) return members;
  const contacts = await providerService.list(asMember(ctx), { groupId: ctx.groupId });
  if (isError(contacts)) return contacts;
  const byId = new Map(contacts.data.map((c) => [c.id, c]));
  const order = emergencyOrder(members.data, contacts.data).flatMap(
    (ref): ({ kind: "member"; userId: string } | { kind: "outside"; contact: Provider })[] => {
      if (ref.kind === "member") return [ref];
      const contact = byId.get(ref.contactId);
      return contact ? [{ kind: "outside", contact }] : [];
    },
  );
  return { members: members.data, order };
};

/** How a saved person relates to the care recipient, in English, as every tool answers (`relationshipOf`). */
export const relationshipText = (contact: Pick<Provider, "type" | "specialty">) => {
  const related = relationshipOf(contact);
  if (!related) return null;
  return "written" in related ? related.written : labelWords({ providerType }, related.kind, ENGLISH);
};
