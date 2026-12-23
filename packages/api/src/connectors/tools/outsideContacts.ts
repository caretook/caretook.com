import type { AppError, Provider } from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  CONTACT_LIMITS,
  emergencyListService,
  isError,
  newError,
  phoneNumberZSchema,
  providerService,
} from "@caretook/data";
import { z } from "zod";
import { emergencySheetPath, linkTo } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS, READ_ANNOTATIONS, WRITE_ANNOTATIONS } from "../registry";
import { loadEmergencyList, relationshipText } from "./emergencyList";
import { asMember } from "./shared";
import { idSuffix } from "./textIds";

// Outside contacts: the saved people on the group's emergency list who aren't
// members of it, through emergencyListService and providerService as the
// member: owners and admins edit, every member reads. One contact by id at a
// time. A phone can be given but is never read back: answers say only whether
// one is on file.

/** The people on the list who aren't members, first to call first, each with their place on it. */
const load = async (ctx: ToolContext) => {
  const list = await loadEmergencyList(ctx);
  if (isError(list)) return list;
  return list.order.flatMap((entry, i) =>
    entry.kind === "outside" ? [{ contact: entry.contact, place: i + 1 }] : [],
  );
};

/** A contact as an answer shows it: never the phone. */
const shown = ({ contact, place }: { contact: Provider; place: number }) => ({
  id: contact.id,
  name: contact.name,
  relationship: relationshipText(contact),
  emergencyRank: place,
  hasPhone: contact.phones.length > 0,
});
type Shown = ReturnType<typeof shown>;

const lineOf = (c: Shown) =>
  `${c.name}${c.relationship ? ` (${c.relationship})` : ""} · emergency contact ${c.emergencyRank}${idSuffix(c.id)}`;

/** What each of the services' fields is called in the tools. */
const FIELDS: Record<string, string> = {
  name: "name",
  relationship: "relationship",
  specialty: "relationship",
  phone: "phone",
  phones: "phone",
};

/** The services' invalid refusals with their issues on the tool's field names (the list's limit is `name`). */
const onFields = <E extends AppError>(error: E) => {
  if (error.code !== "emergencyContactService:invalid" && error.code !== "providerService:invalid")
    return error;
  const issues = (error.meta as { issues?: { path: string; message: string }[] } | undefined)?.issues ?? [];
  return newError({
    code: error.code,
    meta: {
      issues: issues.map(({ path, message }) => {
        const field = String(path)
          .split(".")
          .find((part) => part in FIELDS);
        return { path: field ? FIELDS[field]! : "name", message };
      }),
    },
  });
};

const notFound = () =>
  newError({
    code: "connectorTool:invalid",
    meta: { issues: [{ path: "id", message: "No outside contact has this id. Use list_outside_contacts." }] },
  });

/** The contact as it stands now, for an answer. */
const shownNow = async (ctx: ToolContext, id: string) => {
  const contacts = await load(ctx);
  if (isError(contacts)) return contacts;
  const found = contacts.find(({ contact }) => contact.id === id);
  return found ? shown(found) : notFound();
};

const link = (ctx: ToolContext) => linkTo(ctx.origin, emergencySheetPath(ctx.groupId));

export const listOutsideContacts = defineTool({
  name: "list_outside_contacts",
  title: "List outside contacts",
  description:
    "The care recipient's outside contacts (people outside the care group to call in an emergency, like a neighbor or a relative far away): name, relationship, their place on the emergency order (1 is called first) and whether a phone number is on file. Phone numbers are never shown. Only people on the emergency order are here: someone set_emergency_contacts left out is still saved, and is found with list_providers.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const loaded = await load(ctx);
    if (isError(loaded)) return loaded;
    const contacts = loaded.map(shown);
    const url = link(ctx);
    const body = contacts.length ? contacts.map(lineOf).join("\n") : "No outside contacts.";
    return {
      text: [body, url].join("\n"),
      structured: { contacts, url },
    };
  },
});

const relationshipField = z
  .string()
  .trim()
  .max(CONTACT_LIMITS.relationship)
  .describe('How they relate to the care recipient: "Neighbor", "Daughter". An empty string clears it.');

export const addOutsideContact = defineTool({
  name: "add_outside_contact",
  title: "Add an outside contact",
  description:
    "Add an outside contact: a person outside the care group to call in an emergency. A name and a phone number are needed; the phone can be given but is never shown back. They are saved as one of the group's people and put last on the emergency order at once; set_emergency_contacts moves them. Owners' and admins' assistants only.",
  scope: "readWrite",
  input: z.object({
    name: z.string().trim().min(1).max(CONTACT_LIMITS.name).describe("Their name."),
    relationship: relationshipField.optional(),
    phone: phoneNumberZSchema.describe("Their phone number."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const added = await emergencyListService.addPerson(asMember(ctx), ctx.groupId, {
      id: crypto.randomUUID(),
      name: args.name,
      relationship: args.relationship || null,
      phone: args.phone,
    });
    if (isError(added)) return onFields(added);
    const contact = await shownNow(ctx, added.id);
    if (isError(contact)) return contact;
    const url = link(ctx);
    return {
      text: [`Added outside contact: ${lineOf(contact)}`, url].join("\n"),
      structured: { contact, url },
    };
  },
});

export const updateOutsideContact = defineTool({
  name: "update_outside_contact",
  title: "Update an outside contact",
  description:
    "Change an outside contact's name, relationship or phone number (the first, if they have several); send only what changes. The contact's id is from list_outside_contacts. A phone can be given but is never shown back. Owners' and admins' assistants only.",
  scope: "readWrite",
  input: z.object({
    id: z.uuid().describe("The contact's id from list_outside_contacts."),
    name: z.string().trim().min(1).max(CONTACT_LIMITS.name).optional().describe("Their name."),
    relationship: relationshipField.optional(),
    phone: phoneNumberZSchema.optional().describe("Their phone number."),
  }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const changed = (["name", "relationship", "phone"] as const).filter((f) => args[f] !== undefined);
    if (!changed.length)
      return newError({
        code: "connectorTool:invalid",
        meta: { issues: [{ path: "id", message: "Name at least one field to change." }] },
      });
    const contacts = await load(ctx);
    if (isError(contacts)) return contacts;
    const stored = contacts.find((c) => c.contact.id === args.id)?.contact;
    if (!stored) return notFound();
    const [first, ...others] = stored.phones;
    const saved = await providerService.update(asMember(ctx), stored.id, {
      name: args.name,
      specialty: args.relationship === undefined ? undefined : args.relationship || null,
      phones: args.phone ? [{ label: first?.label ?? "", number: args.phone }, ...others] : undefined,
    });
    if (isError(saved)) return onFields(saved);
    const contact = await shownNow(ctx, stored.id);
    if (isError(contact)) return contact;
    const url = link(ctx);
    return {
      text: [`Updated outside contact: ${lineOf(contact)}`, url].join("\n"),
      structured: { contact, changed, url },
    };
  },
});

export const removeOutsideContact = defineTool({
  name: "remove_outside_contact",
  title: "Remove an outside contact",
  description:
    "Take an outside contact off the emergency order, and delete them unless something else in the care group uses them (a todo, a visit, a note, a tag): then they stay one of the group's saved people. Always ask the member first, naming the contact, and call only once they say yes. The contact's id is from list_outside_contacts. Owners' and admins' assistants only.",
  scope: "readWrite",
  input: z.object({ id: z.uuid().describe("The contact's id from list_outside_contacts.") }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const gone = await emergencyListService.removePerson(asMember(ctx), ctx.groupId, args.id);
    if (isError(gone)) return gone;
    if (!gone) return notFound();
    const url = link(ctx);
    const kept = gone.isDeleted
      ? []
      : ["They're still saved in the care group, as something there uses them."];
    return {
      text: [`Removed outside contact: ${gone.name}`, ...kept, url].join("\n"),
      structured: { id: args.id, name: gone.name, url },
    };
  },
});
