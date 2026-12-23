import type { AssigneeFields } from "@caretook/data/domain";
import type { ToolContext } from "../registry";

import {
  careGroupMemberService,
  careGroupService,
  careRecipientService,
  FALLBACK_TIME_ZONE,
  isError,
  newError,
  providerService,
  userService,
} from "@caretook/data";
import { assigneeOf } from "@caretook/data/domain";

// What several tools read: the group, its recipient and the members' public
// names. Every read is in the actor's scope and the grant's group.

export const eq = (value: string) => ({ type: "eq" as const, value });

/** The service context for a call: the member, and the caller's transaction when it has one. */
export const asMember = (ctx: ToolContext) => ({ authUser: ctx.authUser, ...(ctx.tx ? { tx: ctx.tx } : {}) });

/** The group and its care recipient (the recipient's zone is every answer's zone). */
export const loadGroup = async (ctx: ToolContext) => {
  const group = await careGroupService.getById(asMember(ctx), ctx.groupId);
  if (isError(group)) return group;
  if (!group) return newError({ code: "careGroupService:notFound" });
  const recipients = await careRecipientService.list(asMember(ctx), { filter: { groupId: eq(ctx.groupId) } });
  if (isError(recipients)) return recipients;
  const recipient = recipients.data[0] ?? null;
  return { group, recipient, timeZone: recipient?.timeZone ?? FALLBACK_TIME_ZONE };
};

/**
 * Who has a todo, for a member's AI: a member, a saved person or a typed name;
 * null when nobody has it (a saved person deleted since). A saved person linked
 * to a member is that member; of any other it gives the name, nothing else.
 */
export const loadAssignees = async (
  ctx: ToolContext,
  members: readonly { id: string; name: string | null }[],
) => {
  const people = await providerService.list(asMember(ctx), { groupId: ctx.groupId });
  if (isError(people)) return people;
  const memberNames = new Map(members.map((m) => [m.id, m.name]));
  const contacts = new Map(
    people.data.map(({ id, name, memberUserId }) => [
      id,
      { name, memberId: memberUserId && memberNames.has(memberUserId) ? memberUserId : null },
    ]),
  );
  return (todo: AssigneeFields): { id: string | null; name: string | null } | null => {
    const contact = (todo.contactId && contacts.get(todo.contactId)) || null;
    const who = assigneeOf({ ...todo, contact });
    if (who.type === "member") return { id: who.userId, name: memberNames.get(who.userId) ?? null };
    if (who.type === "contact") return contact && { id: null, name: contact.name };
    return who.type === "name" ? { id: null, name: who.name } : null;
  };
};

/** The group's members: name and role only (never an email or a phone). */
export const loadMembers = async (ctx: ToolContext) => {
  const members = await careGroupMemberService.list(asMember(ctx), {
    filter: { groupId: eq(ctx.groupId) },
    paginate: { page: 1, limit: 100 },
  });
  if (isError(members)) return members;
  const userIds = members.data.map((m) => m.userId);
  const users = userIds.length
    ? await userService.list(asMember(ctx), {
        filter: { id: { type: "inArray", value: userIds } },
        paginate: { page: 1, limit: 100 },
      })
    : { data: [] };
  if (isError(users)) return users;
  return members.data.map((m) => ({
    id: m.userId,
    name: users.data.find((u) => u.id === m.userId)?.name ?? null,
    role: m.role,
  }));
};
