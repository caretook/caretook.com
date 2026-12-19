import type { AppError } from "@caretook/data";
import type { ToolContext } from "../registry";

import {
  CONTACT_LIMITS,
  careRecipientDetailsService,
  isError,
  newError,
  phoneNumberZSchema,
} from "@caretook/data";
import { z } from "zod";
import { emergencySheetPath, linkTo } from "../links";
import { defineTool, OVERWRITE_ANNOTATIONS, READ_ANNOTATIONS, WRITE_ANNOTATIONS } from "../registry";
import { asMember } from "./shared";
import { idSuffix } from "./textIds";

// Outside contacts (people outside the care group who can be called in an
// emergency) through careRecipientDetailsService as the member: owners and
// admins edit, writers read. Each write changes one contact by id in the
// stored list, which the service reads and saves under its locks, so two
// writes at once both stick.
// A phone can be given but is never read back: answers say only whether one
// is on file.

type Stored = { id: string; name: string; relationship: string | null; phone: string };

/** The stored contacts, in the emergency order (unranked last), with the rank the service keeps. */
const load = async (ctx: ToolContext) => {
  const details = await careRecipientDetailsService.get(asMember(ctx), ctx.groupId);
  if (isError(details)) return details;
  return [...details.outsideContacts].sort(
    (a, b) => (a.emergencyRank ?? Infinity) - (b.emergencyRank ?? Infinity),
  );
};

/** What the service takes back: no rank (it keeps each contact's own). */
const plain = (c: Stored): Stored => ({
  id: c.id,
  name: c.name,
  relationship: c.relationship,
  phone: c.phone,
});

/** A contact as an answer shows it: never the phone. */
const shown = (c: Stored & { emergencyRank?: number | null }) => ({
  id: c.id,
  name: c.name,
  relationship: c.relationship,
  emergencyRank: c.emergencyRank ?? null,
  hasPhone: Boolean(c.phone),
});
type Shown = ReturnType<typeof shown>;

const lineOf = (c: Shown) =>
  `${c.name}${c.relationship ? ` (${c.relationship})` : ""}${
    c.emergencyRank ? ` · emergency contact ${c.emergencyRank}` : ""
  }${c.hasPhone ? "" : " · no phone"}${idSuffix(c.id)}`;

/** The service's invalid refusal with its issues on the tool's field names (`0.phone` is `phone`; the list limit is `name`). */
const onFields = <E extends ReturnType<typeof newError>>(error: E): E => {
  if (error.code !== "careRecipientDetailsService:invalid") return error;
  const issues = (error.meta as { issues?: { path: string; message: string }[] } | undefined)?.issues ?? [];
  return newError({
    code: "careRecipientDetailsService:invalid",
    meta: {
      issues: issues.map((i) => {
        const field = i.path.split(".").filter((p) => !/^\d+$/.test(p))[0];
        return { path: field === "id" || !field ? "name" : field, message: i.message };
      }),
    },
  }) as E;
};

const notFound = () =>
  newError({
    code: "connectorTool:invalid",
    meta: { issues: [{ path: "id", message: "No outside contact has this id. Use list_outside_contacts." }] },
  });

/**
 * Change the stored list as the member, `change` given it as stored (locked
 * until saved); the answer is the saved contacts, never their phones.
 */
const save = async (ctx: ToolContext, change: (stored: Stored[]) => Stored[] | AppError) => {
  const saved = await careRecipientDetailsService.changeOutsideContacts(
    asMember(ctx),
    ctx.groupId,
    (stored) => {
      const changed = change(stored);
      return isError(changed) ? changed : changed.map(plain);
    },
  );
  if (isError(saved)) return onFields(saved);
  if (!saved) return newError({ code: "careRecipientService:notFound" });
  return saved.outsideContacts;
};

const link = (ctx: ToolContext) => linkTo(ctx.origin, emergencySheetPath(ctx.groupId));

export const listOutsideContacts = defineTool({
  name: "list_outside_contacts",
  title: "List outside contacts",
  description:
    "The care recipient's outside contacts (people outside the care group, like a neighbor or a relative far away): name, relationship, their place on the emergency order (1 is called first; none when unranked) and whether a phone number is on file. Phone numbers are never shown. Owners', admins' and caretakers' assistants see them; a viewer's assistant gets none.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: async (_args, ctx) => {
    const loaded = await load(ctx);
    // A viewer isn't shown these details at all, as in the app: no contacts, not a failure.
    if (isError(loaded) && loaded.code !== "careRecipientDetailsService:notAllowed") return loaded;
    const contacts = isError(loaded) ? [] : loaded.map(shown);
    const url = link(ctx);
    const body = isError(loaded)
      ? "Outside contacts aren't shown to a viewer."
      : contacts.length
        ? contacts.map(lineOf).join("\n")
        : "No outside contacts.";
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
    "Add an outside contact: a person outside the care group to call in an emergency. A name and a phone number are needed; the phone can be given but is never shown back. The contact isn't on the emergency order until set_emergency_contacts puts it there. Owners' and admins' assistants only.",
  scope: "readWrite",
  input: z.object({
    name: z.string().trim().min(1).max(CONTACT_LIMITS.name).describe("Their name."),
    relationship: relationshipField.optional(),
    phone: phoneNumberZSchema.describe("Their phone number."),
  }),
  annotations: WRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    const added: Stored = {
      id: crypto.randomUUID(),
      name: args.name,
      relationship: args.relationship || null,
      phone: args.phone,
    };
    const saved = await save(ctx, (stored) => [...stored, added]);
    if (isError(saved)) return saved;
    const contact = shown(saved.find((c) => c.id === added.id) ?? { ...added, emergencyRank: null });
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
    "Change an outside contact's name, relationship or phone number; send only what changes. The contact's id is from list_outside_contacts. A phone can be given but is never shown back. Owners' and admins' assistants only.",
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
    const saved = await save(ctx, (stored) =>
      stored.some((c) => c.id === args.id)
        ? stored.map((c) =>
            c.id === args.id
              ? {
                  ...c,
                  name: args.name ?? c.name,
                  relationship: args.relationship === undefined ? c.relationship : args.relationship || null,
                  phone: args.phone ?? c.phone,
                }
              : c,
          )
        : notFound(),
    );
    if (isError(saved)) return saved;
    const contact = shown(saved.find((c) => c.id === args.id)!);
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
    "Remove an outside contact (they also leave the emergency order, which is renumbered). Always ask the member first, naming the contact, and call only once they say yes. The contact's id is from list_outside_contacts. Owners' and admins' assistants only.",
  scope: "readWrite",
  input: z.object({ id: z.uuid().describe("The contact's id from list_outside_contacts.") }),
  annotations: OVERWRITE_ANNOTATIONS,
  handler: async (args, ctx) => {
    let gone: Stored | undefined;
    const saved = await save(ctx, (stored) => {
      gone = stored.find((c) => c.id === args.id);
      return gone ? stored.filter((c) => c.id !== args.id) : notFound();
    });
    if (isError(saved)) return saved;
    if (!gone) return notFound();
    const url = link(ctx);
    return {
      text: [`Removed outside contact: ${gone.name}`, url].join("\n"),
      structured: { id: gone.id, name: gone.name, url },
    };
  },
});
