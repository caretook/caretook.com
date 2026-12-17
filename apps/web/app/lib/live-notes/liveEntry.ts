import type { TFunction } from "i18next";
import type { NoteDocumentKind } from "@caretook/data/schema";

import { entryShell } from "@caretook/data/i18n";

// The pure decisions behind a live entry (a note, an event or lab results, whose
// text is its live document). No database or React here:
// lib/live-notes/liveEntry.sync.ts writes, and the entry route wires it to the
// editor. Unit-tested in web:unit.
//
// Lifecycle: `/entries/new?kind=note|event|labResults` opens a draft with an id made on the
// device. Nothing is written until the first real change (text in the
// document, or a title); then the entry and its document are saved together
// and the URL is replaced with `/entries/:id`.

/** The `:entryId` that means "a new entry": `/entries/new?kind=note`. */
export const NEW_ENTRY = "new";

/** Kinds with a page of their own to write on, started there as a draft: those with a live document. */
export type LiveEntryKind = NoteDocumentKind;

// Typed from `NOTE_DOCUMENT_KINDS`, so a kind missing here, or one too many, fails typecheck. Not
// imported as a value: the app's frame loads this file, and the schema would bring Yjs into it.
const LIVE_KINDS: Record<LiveEntryKind, true> = { note: true, event: true, labResults: true };
export const LIVE_ENTRY_KINDS = Object.keys(LIVE_KINDS) as LiveEntryKind[];

export const isLiveEntryKind = (kind: string | null | undefined): kind is LiveEntryKind =>
  (LIVE_ENTRY_KINDS as readonly string[]).includes(kind ?? "");

/** What a draft has so far: the document's plain text and the title field. */
export type DraftState = { saved: boolean; text: string; title: string };

/**
 * Whether to save the draft now. Only a real change counts: text in the
 * document or a title. Opening the editor, focusing it or toggling bold on
 * nothing doesn't, so a misfire leaves nothing on the timeline.
 */
export const shouldMaterialize = ({ saved, text, title }: DraftState) =>
  !saved && (text.trim() !== "" || title.trim() !== "");

/** What an event is called until someone names it. */
export const DEFAULT_EVENT_TITLE = "Event";

/**
 * The title a live entry is saved with. Notes and lab results may have none. An event needs
 * one, so an unnamed event (never named, or its name cleared) is "Event":
 * writing is never blocked on naming it.
 */
export const savedTitle = (kind: LiveEntryKind, title: string): string | null =>
  title.trim() || (kind === "event" ? DEFAULT_EVENT_TITLE : null);

/** Whether an event still has no name of its own: none yet, or the default "Event". */
export const isUnnamedEvent = (kind: string, title: string | null | undefined) =>
  kind === "event" && [DEFAULT_EVENT_TITLE, ""].includes(title?.trim() ?? "");

/**
 * What the title field shows and asks for. An unnamed event shows an empty
 * field: "Enter a title to save" on a draft (B-692: a title is what saves
 * it), then the gentle "Add a title" once it's saved as "Event". The field's
 * accessible name stays "Title". Any other kind's title is optional. English without
 * `t` (the text in use isn't imported here: the app's frame would load it).
 */
export const titleField = (
  kind: LiveEntryKind,
  title: string | null,
  saved: boolean,
  t?: TFunction<"entryShell">,
): { value: string; placeholder: string } => {
  const say = (key: keyof typeof entryShell.text.titleField) =>
    t ? t(`titleField.${key}`) : entryShell.text.titleField[key];
  if (!isUnnamedEvent(kind, title)) return { value: title ?? "", placeholder: say("title") };
  return { value: "", placeholder: say(saved ? "add" : "enterToSave") };
};

/** A text's first line with anything in it, trimmed ("" for none): what names an untitled note. */
export const firstLine = (text: string | null | undefined) =>
  (text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean) ?? "";
