import type { AppCallContext, AppEndpoint } from "./table";

import { appGroupService, isError, newError } from "@caretook/data";
import { appRoleZSchema, newCareGroupZSchema } from "@caretook/data/schema";
import { z } from "zod";
import { callerOf, defineEndpoint } from "./table";

// The apps' API's care group calls. Who may see and do what is
// `appGroupService`'s alone: a row calls it as the token's person and app,
// and maps the answer to the API's shape.

const recipientSchema = z.object({
  name: z.string(),
  preferredName: z.string().nullable(),
  timeZone: z.string().describe("IANA time zone."),
});

const groupSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string().describe("The person's role in this app: `owner`, `admin` or one of the app's own."),
  recipient: recipientSchema.nullable(),
});

const memberSchema = z.object({
  id: z.string().describe("The same id as `/me` gives that person."),
  name: z.string().nullable(),
  picture: z.string().nullable(),
  role: z.string().nullable().describe("Their role in this app; null when they have none."),
  caretookRole: z
    .string()
    .nullable()
    .optional()
    .describe("Their role in Caretook (null: none). Only when the caller is an owner or admin."),
});

/** The token's person, as the service takes an actor, and its app. */
const actorOf = (ctx: AppCallContext) => {
  const { authUser, app } = callerOf(ctx);
  return { actor: { authUser }, appId: app.id };
};

const memberOf = ({ image, ...person }: appGroupService.AppGroupPerson) => ({
  ...person,
  picture: image || null,
});

export const GROUP_ENDPOINTS: readonly AppEndpoint[] = [
  defineEndpoint({
    id: "listGroups",
    method: "GET",
    path: "/groups",
    summary: "The person's care groups in this app",
    access: "app_groups",
    output: z.object({ groups: z.array(groupSchema) }),
    status: 200,
    handler: async (_input, ctx) => {
      const { actor, appId } = actorOf(ctx);
      const groups = await appGroupService.list(actor, { appId });
      return isError(groups) ? groups : { groups };
    },
  }),
  defineEndpoint({
    id: "startGroup",
    method: "POST",
    path: "/groups",
    summary: "Start a care group, with the person as its owner",
    description: "409 `groupLimitReached`: the person has started as many care groups as their plan allows.",
    access: "app_groups",
    input: newCareGroupZSchema,
    output: groupSchema,
    status: 201,
    handler: (group, ctx) => {
      const { actor, appId } = actorOf(ctx);
      return appGroupService.start(actor, { appId, group });
    },
  }),
  defineEndpoint({
    id: "getGroup",
    method: "GET",
    path: "/groups/{groupId}",
    summary: "One care group",
    access: "app_groups",
    output: groupSchema,
    status: 200,
    handler: (_input, ctx) => {
      const { actor, appId } = actorOf(ctx);
      return appGroupService.get(actor, { appId, groupId: ctx.params.groupId! });
    },
  }),
  defineEndpoint({
    id: "getGroupRecipient",
    method: "GET",
    path: "/groups/{groupId}/recipient",
    summary: "The person cared for: their name, preferred name and time zone",
    access: "app_groups",
    output: recipientSchema,
    status: 200,
    handler: async (_input, ctx) => {
      const { actor, appId } = actorOf(ctx);
      const group = await appGroupService.get(actor, { appId, groupId: ctx.params.groupId! });
      if (isError(group)) return group;
      return group.recipient ?? newError({ code: "appGroupService:notFound" });
    },
  }),
  defineEndpoint({
    id: "listGroupMembers",
    method: "GET",
    path: "/groups/{groupId}/members",
    summary: "The people in a care group",
    description:
      "Owners and admins get everyone in the group; anyone else gets the people with a role in this app.",
    access: "app_groups",
    output: z.object({ members: z.array(memberSchema) }),
    status: 200,
    handler: async (_input, ctx) => {
      const { actor, appId } = actorOf(ctx);
      const people = await appGroupService.members(actor, { appId, groupId: ctx.params.groupId! });
      return isError(people) ? people : { members: people.map(memberOf) };
    },
  }),
  defineEndpoint({
    id: "setGroupMemberRole",
    method: "PUT",
    path: "/groups/{groupId}/members/{userId}",
    summary: "Give or change a person's role in this app",
    description:
      "Owners and admins only, for someone already in the group. 409 `managedInCaretook`: the person is an owner or admin.",
    access: "app_groups",
    input: z.object({ role: appRoleZSchema }),
    output: memberSchema,
    status: 200,
    handler: async ({ role }, ctx) => {
      const { actor, appId } = actorOf(ctx);
      const groupId = ctx.params.groupId!;
      const set = await appGroupService.setRole(actor, {
        appId,
        groupId,
        userId: ctx.params.userId!,
        role,
      });
      if (isError(set)) return set;
      // The answer is the member as the list shows them.
      const people = await appGroupService.members(actor, { appId, groupId });
      if (isError(people)) return people;
      const person = people.find((each) => each.id === set.id);
      return person ? memberOf(person) : newError({ code: "appGroupService:notFound" });
    },
  }),
  defineEndpoint({
    id: "removeGroupMemberRole",
    method: "DELETE",
    path: "/groups/{groupId}/members/{userId}",
    summary: "Take away a person's role in this app",
    description:
      "Owners and admins only. Nothing changes in Caretook. 409 `managedInCaretook`: the person is an owner or admin.",
    access: "app_groups",
    output: null,
    status: 204,
    handler: async (_input, ctx) => {
      const { actor, appId } = actorOf(ctx);
      const removed = await appGroupService.removeRole(actor, {
        appId,
        groupId: ctx.params.groupId!,
        userId: ctx.params.userId!,
      });
      return isError(removed) ? removed : null;
    },
  }),
];
