import type { AssistantFile } from "@caretook/data";
import type { ToolContext } from "../registry";

import { documentService, isError, newError } from "@caretook/data";
import { isImageMime } from "@caretook/data/domain";
import { z } from "zod";
import { defineTool, READ_ANNOTATIONS } from "../registry";
import { zonedIso } from "../time";
import { LIST_PAGE_MAX, pageOf, pagingInput } from "./readSupport";
import { asMember, loadGroup } from "./shared";
import { idSuffix, moreLines } from "./textIds";

// list_files and view_file: the photos and documents the member can see, where
// the group's owner lets assistants see files and the member's consent names
// them. Neither says anything about a file, not even that there is one, before
// that is checked. Files kept as an ID or an insurance card are left out by the
// service, as if they weren't there.

/** Null when files may be sent; else why not, with what would change it. */
const refusal = ({ files }: ToolContext) =>
  files === "allowed"
    ? null
    : newError({ code: files === "off" ? "connectorTool:filesOff" : "connectorTool:filesReconnect" });

const OWNER_WORDS = {
  provider: "provider",
  medication: "medication",
  carePeriod: "care period",
  todo: "todo",
} as const;

const ENTRY_WORDS: Record<string, string> = { labResults: "lab results", vital: "vitals" };

const toFile = (file: AssistantFile, timeZone: string) => ({
  id: file.id,
  name: file.name,
  type: isImageMime(file.mime) ? "picture" : "pdf",
  // What it was kept as on the profile; a file on an entry or a record has none.
  kind: file.on ? null : file.kind === "directive" ? "advance directive" : "other",
  addedAt: zonedIso(file.createdAt, timeZone),
  disturbingReason: file.disturbingReason,
  on:
    file.on?.type === "entry"
      ? { ...file.on, occurredAt: zonedIso(file.on.occurredAt, timeZone) }
      : (file.on ?? { type: "profile" as const }),
});
type ShownFile = ReturnType<typeof toFile>;

/** What a file is on, in words with its id: "on the note "Checkup" of 2026-12-01T… (note id …)". */
const onWords = ({ on, kind }: ShownFile) => {
  if (on.type === "profile") return `on the profile, kept as ${kind}`;
  if (on.type === "entry") {
    const what = ENTRY_WORDS[on.kind] ?? on.kind;
    return `on the ${what}${on.title ? ` "${on.title}"` : ""} of ${on.occurredAt}${idSuffix(on.id, "entry")}`;
  }
  return `on the ${OWNER_WORDS[on.type]} "${on.name}"${idSuffix(on.id, OWNER_WORDS[on.type])}`;
};

const describe = (file: ShownFile) =>
  `"${file.name}" (${file.type === "pdf" ? "PDF" : "picture"}), ${onWords(file)}, added ${file.addedAt}${
    file.disturbingReason ? `; marked as possibly disturbing: ${file.disturbingReason}` : ""
  }`;

export const listFiles = defineTool({
  name: "list_files",
  title: "List photos and documents",
  description: `The photos and documents the member can see in the care group, newest first: each one's name, whether it is a picture or a PDF, what it is on (a timeline entry, a provider, a medication, a care period, a todo or the care recipient's profile), when it was added and any warning that it may be disturbing. Only where the group's owner lets assistants see files. Files kept as an ID or an insurance card are never included. At most ${LIST_PAGE_MAX} a page. Use view_file to look at a picture.`,
  scope: "read",
  input: z.object({
    onId: z
      .uuid()
      .optional()
      .describe("Only the files on this timeline entry, provider, medication, care period or todo (its id)."),
    ...pagingInput,
  }),
  annotations: READ_ANNOTATIONS,
  handler: async (args, ctx) => {
    const refused = refusal(ctx);
    if (refused) return refused;
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const all = await documentService.listForAssistant(asMember(ctx), ctx.groupId, args.onId);
    if (isError(all)) return all;
    const { items, nextCursor } = pageOf(all, args);
    const files = items.map((file) => toFile(file, loaded.timeZone));
    const text = files.length
      ? [
          `${files.length} file${files.length === 1 ? "" : "s"}, newest first (${loaded.timeZone}):`,
          ...files.map((file) => `- ${describe(file)}${idSuffix(file.id, "file")}`),
          ...moreLines(nextCursor),
        ].join("\n")
      : "No files.";
    return { text, structured: { timeZone: loaded.timeZone, files, nextCursor } };
  },
});

export const viewFile = defineTool({
  name: "view_file",
  title: "Look at a picture",
  description:
    "Shows one of the care group's pictures (a file id from list_files), with its name, what it is on, when it was added and any warning that it may be disturbing: say so to the member before describing one that is. A PDF can't be shown: only its name is given. Only where the group's owner lets assistants see files.",
  scope: "read",
  input: z.object({ fileId: z.uuid().describe("The file's id, from list_files.") }),
  annotations: READ_ANNOTATIONS,
  handler: async (args, ctx) => {
    const refused = refusal(ctx);
    if (refused) return refused;
    const loaded = await loadGroup(ctx);
    if (isError(loaded)) return loaded;
    const opened = await documentService.openForAssistant(asMember(ctx), ctx.groupId, args.fileId);
    if (isError(opened)) return opened;
    const file = toFile(opened.file, loaded.timeZone);
    const { picture } = opened;
    const lines = [`${describe(file)}${idSuffix(file.id, "file")}.`];
    if (!picture) lines.push("A PDF can't be shown here. The member can open it in Caretook.");
    if (picture?.preview) lines.push("The picture is too large to send whole, so this is its small preview.");
    return {
      text: lines.join("\n"),
      structured: { file, shown: picture ? (picture.preview ? "preview" : "whole") : "no" },
      ...(picture && {
        images: [{ mimeType: picture.mime, data: Buffer.from(picture.bytes).toString("base64") }],
      }),
    };
  },
});
