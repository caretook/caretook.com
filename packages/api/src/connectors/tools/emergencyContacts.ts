import type { AppError, EmergencyListInput } from "@caretook/data";
import type { ToolContext } from "../registry";

import { emergencyListService, isError, newError, userService } from "@caretook/data";
import { z } from "zod";
import { emergencySheetPath, linkTo } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS, READ_ANNOTATIONS } from "../registry";
import { loadEmergencyList, relationshipText } from "./emergencyList";
import { asMember } from "./shared";
import { idSuffix } from "./textIds";

// The group's emergency order (one list across its members and its saved
// people, and one primary member) through emergencyListService as the member:
// owners and admins set it, every member reads it. Members are named by name
// or user id and resolved only in the grant's group; saved people are named
// by id. Phones are never shown: only whether the service accepts a
// member (one who shares a phone).

type Entry = {
  kind: "member" | "outside";
  id: string;
  name: string;
  relationship?: string | null;
  primary?: boolean;
};

/** The order as it stands, and the primary member (who may be off the order). */
const readOrder = async (ctx: ToolContext) => {
  const list = await loadEmergencyList(ctx);
  if (isError(list)) return list;
  const { members } = list;
  const users = members.length
    ? await userService.list(asMember(ctx), {
        filter: { id: { type: "inArray", value: members.map((m) => m.userId) } },
        paginate: { page: 1, limit: 100 },
      })
    : { data: [] };
  if (isError(users)) return users;
  const nameOf = (userId: string) => users.data.find((u) => u.id === userId)?.name ?? "Member";

  const primaryUserId = members.find((m) => m.isPrimaryContact)?.userId ?? null;
  const order = list.order.map((entry): Entry => {
    if (entry.kind === "member")
      return {
        kind: "member",
        id: entry.userId,
        name: nameOf(entry.userId),
        primary: entry.userId === primaryUserId,
      };
    const { contact } = entry;
    return { kind: "outside", id: contact.id, name: contact.name, relationship: relationshipText(contact) };
  });
  const primary = primaryUserId ? { id: primaryUserId, name: nameOf(primaryUserId) } : null;
  return { order, primary, members: members.map((m) => ({ id: m.userId, name: nameOf(m.userId) })) };
};

const lineOf = (e: Entry, i: number) =>
  `${i + 1}. ${e.name}${e.kind === "outside" ? ` (outside contact${e.relationship ? `, ${e.relationship}` : ""})` : ""}${
    e.primary ? " · primary contact" : ""
  }${idSuffix(e.id)}`;

const answer = (
  ctx: ToolContext,
  state: { order: Entry[]; primary: { id: string; name: string } | null },
) => {
  const url = linkTo(ctx.origin, emergencySheetPath(ctx.groupId));
  const lines = state.order.length ? state.order.map(lineOf).join("\n") : "The emergency order is empty.";
  const primary = state.primary
    ? `Primary contact: ${state.primary.name}${idSuffix(state.primary.id)}${
        state.order.some((e) => e.kind === "member" && e.id === state.primary!.id)
          ? ""
          : " (not on the order)"
      }`
    : "No primary contact.";
  return { lines, primary, url };
};

export const emergencyContacts = defineTool({
  name: "emergency_contacts",
  title: "Emergency contacts",
  description:
    "The care group's emergency order, first to call first: members with a phone number in the group, and outside contacts. Each entry is a member (user id, name) or an outside contact (id, name, relationship), and the primary contact member is flagged. Phone numbers are never shown.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const state = await readOrder(ctx);
    if (isError(state)) return state;
    const { lines, primary, url } = answer(ctx, state);
    return {
      text: [lines, primary, url].join("\n"),
      structured: { order: state.order, primary: state.primary, url },
    };
  },
});

const entryInput = z.union([
  z.strictObject({
    member: z.string().trim().min(1).describe("A member's name or user id (from group_overview)."),
  }),
  z.strictObject({
    contactId: z.uuid().describe("A saved person's id (from list_outside_contacts or list_providers)."),
  }),
]);

const invalidAt = (path: string, message: string) =>
  newError({ code: "connectorTool:invalid", meta: { issues: [{ path, message }] } });

/** A member's user id from a name or an id, in the group's members only. */
const resolve = (
  who: string,
  members: readonly { id: string; name: string }[],
): { id: string } | { problem: string } => {
  const byId = members.find((m) => m.id === who.toLowerCase());
  if (byId) return byId;
  const named = members.filter((m) => m.name.trim().toLowerCase() === who.toLowerCase());
  if (named.length === 1) return named[0]!;
  return {
    problem: named.length
      ? "Several members have this name. Send the user id from group_overview."
      : "No member of this group has this name or id. Use group_overview.",
  };
};

/** The service's refusal on the tool's fields: an entry's index (`order.<i>`), or `primary`. */
const onFields = (error: AppError) => {
  if (error.code !== "emergencyContactService:noPhone" && error.code !== "emergencyContactService:invalid")
    return error;
  const issues = (error.meta as { issues?: { path: string; message: string }[] } | undefined)?.issues;
  return newError({
    code: error.code,
    meta: {
      issues: (issues ?? []).map(({ path, message }) => ({
        path: path === "primaryUserId" ? "primary" : `order.${path.replace("people.", "")}`,
        message,
      })),
    },
  });
};

export const setEmergencyContacts = defineTool({
  name: "set_emergency_contacts",
  title: "Set the emergency contacts",
  description:
    "Set the whole emergency order, first to call first, and optionally the primary contact member. Anyone left out is taken off the order, so call emergency_contacts first and send the full order. Members must share a phone number with the group; an outside contact's id is from list_outside_contacts, and any other person the group has saved, with a phone number, can be put on it by their id from list_providers. An outside contact left out is off list_outside_contacts too, but stays saved: list_providers finds them. Owners' and admins' assistants only.",
  scope: "readWrite",
  input: z.object({
    order: z
      .array(entryInput)
      .max(60)
      .describe('The whole order: entries like { "member": "Ana Example" } or { "contactId": "<id>" }.'),
    primary: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "The member (name or user id) providers should call first. Leave out to keep the current one.",
      ),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const before = await readOrder(ctx);
    if (isError(before)) return before;

    const people: EmergencyListInput["people"] = [];
    for (const [i, entry] of args.order.entries()) {
      if ("contactId" in entry) {
        people.push({ kind: "contact", contactId: entry.contactId });
        continue;
      }
      const found = resolve(entry.member, before.members);
      if ("problem" in found) return invalidAt(`order.${i}`, found.problem);
      people.push({ kind: "member", userId: found.id });
    }
    let primaryUserId: string | undefined;
    if (args.primary !== undefined) {
      const found = resolve(args.primary, before.members);
      if ("problem" in found) return invalidAt("primary", found.problem);
      primaryUserId = found.id;
    }

    const saved = await emergencyListService.saveList(asMember(ctx), ctx.groupId, { people, primaryUserId });
    if (isError(saved)) return onFields(saved);

    const after = await readOrder(ctx);
    if (isError(after)) return after;
    const { lines, primary, url } = answer(ctx, after);
    return {
      text: ["Saved the emergency order:", lines, primary, url].join("\n"),
      structured: { order: after.order, primary: after.primary, url },
    };
  },
});
