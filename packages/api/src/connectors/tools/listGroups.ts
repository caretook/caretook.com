import type { ToolContext } from "../registry";

import { isError } from "@caretook/data";
import { CONNECTOR_READ_ONLY_BY_OWNER_LABEL } from "@caretook/data/schema";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { loadGroup } from "./shared";

/**
 * The care groups this connection reaches, as verified for this call: each
 * group's id and name, its care recipient's preferred name, this
 * connection's scope there and whether its owner made it read only, by
 * name. Each
 * group is read through the services as the member in that group alone.
 * Never a member's or the recipient's contact details.
 */
export const listGroups = defineTool({
  name: "list_groups",
  title: "Connected care groups",
  description:
    "The care groups this connection reaches: each one's id and name, the care recipient's preferred name, whether this connection may add entries there, and whether the group's owner made it read only. Give other tools a group's id or name as their group argument.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  acrossGroups: true,
  handler: async (_input, ctx) => {
    const reached = ctx.connectionGroups ?? [
      {
        groupId: ctx.groupId,
        role: ctx.role,
        scope: ctx.scope,
        readOnlyByOwner: ctx.readOnlyByOwner ?? false,
      },
    ];
    const groups = [];
    for (const one of reached) {
      const inGroup: ToolContext = {
        ...ctx,
        authUser: { ...ctx.authUser, groupRoles: { [one.groupId]: one.role } },
        groupId: one.groupId,
        role: one.role,
        scope: one.scope,
        readOnlyByOwner: one.readOnlyByOwner,
      };
      const loaded = await loadGroup(inGroup);
      if (isError(loaded)) return loaded;
      const { group, recipient } = loaded;
      groups.push({
        id: one.groupId,
        name: group.name,
        recipient: recipient ? { preferredName: recipient.preferredName || recipient.name } : null,
        scope: one.scope,
        readOnlyByOwner: one.readOnlyByOwner,
      });
    }

    // By name (then id), so the answer reads the same on every call.
    groups.sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id));
    const lines = groups.map((g) => {
      const who = g.recipient ? ` for ${g.recipient.preferredName}` : "";
      const can =
        g.scope === "readWrite"
          ? "can read and add entries"
          : g.readOnlyByOwner
            ? `can only read (${CONNECTOR_READ_ONLY_BY_OWNER_LABEL})`
            : "can only read";
      return `- ${g.name}${who} (id ${g.id}): this connection ${can}.`;
    });
    const count = groups.length === 1 ? "1 care group" : `${groups.length} care groups`;
    const text = [
      `This connection reaches ${count}. Name one as the group argument (its id or name) in other tools.`,
      ...lines,
    ].join("\n");
    return { text, structured: { groups } };
  },
});
