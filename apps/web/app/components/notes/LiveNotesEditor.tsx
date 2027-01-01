import type { FileOwner } from "@caretook/data/domain";
import type { Editor } from "@tiptap/react";
import type { Ref } from "react";
import type { BindNoteDocOptions, NoteDocParts } from "~/lib/live-notes/notes.sync";
import type { MentionFromGroup, MentionMember, MentionProvider } from "~/lib/providers/mentionOptions";
import type { ImportSource } from "~/lib/providers/providerImport";
import type { NoteFullScreenOptions } from "./NoteFullScreen";
import type { MentionAddResult, MentionKind } from "./useMentionPopup";

import { entryWords } from "@caretook/data/i18n";
import Collaboration from "@tiptap/extension-collaboration";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, ImagePlus, Italic, List, ListOrdered, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Button, EmptyState, IconButton, Message, TITLE_SECTION } from "~/components/ui";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { bindNoteDoc, createNoteDoc } from "~/lib/live-notes/notes.sync";
import { useOtherGroupProviders } from "~/lib/providers/otherGroupProviders.sync";
import { createProvider, importProviders } from "~/lib/providers/providers.sync";
import { MentionTargets } from "./MentionChip";
import { MentionPopup, mentionOptionId } from "./MentionPopup";
import { BAR, BOX, ROUNDED, TEXT_LINES, textRoom } from "./noteFrame";
import { NoteFullScreen } from "./NoteFullScreen";
import { NotePhoto, NotePhotoOwner } from "./NotePhoto";
import { ProviderMention, useMentionPopup } from "./useMentionPopup";
import { NOTE_FRAGMENT, NOTE_PHOTO_NODE } from "@caretook/data/domain";

/** Full screen: the bar clear of a notch (top and sides), the text clear of the sides and home bar. */
const SAFE_BAR =
  "pt-[max(0.25rem,env(safe-area-inset-top))] pr-[max(0.25rem,env(safe-area-inset-right))] pl-[max(0.25rem,env(safe-area-inset-left))]";
const SAFE_TEXT =
  "pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]";

const NO_PROVIDERS: readonly MentionProvider[] = [];
const NO_MEMBERS: readonly MentionMember[] = [];

/** What a page can do with the editor it shows. */
export type LiveNotesEditorHandle = {
  /** Put the cursor back in the document (where it was, else the start). */
  focus: () => void;
};

/**
 * A live document: a Tiptap editor on a Y.Doc that's kept in step with the
 * local database (see lib/live-notes/notes.sync.ts). Writers edit; viewers watch the
 * same document update, read-only. Remount it (`key`) for another document.
 * `ref` gives a `LiveNotesEditorHandle` (optional).
 *
 * Mentions: every document can hold them (chips with the provider's current
 * name, linking to their page). With `providers` (the group's, deleted ones
 * included so their chips grey), writers get an `@` popup over them; a pick
 * inserts the mention and calls `onMention` (the entry page links the
 * provider to the entry). Deleting a mention calls nothing. The popup's
 * last row adds the typed name as a provider (a clinician), then mentions
 * it: through `onAdd` when given (the entry page creates and links), else
 * `createProvider` in this group. Once something is typed, the popup also
 * lists the user's other groups' matches under "From <group>"; a pick copies
 * the provider here and mentions the copy: through `onImport` when given
 * (the entry page imports and links), else `importProviders` (no link).
 * With `members` (the group's current members), the popup also lists
 * matching members after the providers; a pick inserts a mention with the
 * member's user id and calls `onMention` with it and "member". Their chips
 * show the current name and open nothing; a former member's is greyed.
 * `linkMentions={false}` shows the chips as names, not links (the easy
 * roles, who can't open a provider's page). `mentionPopup={false}` keeps
 * the chips but offers no popup (a writer who can't add providers).
 *
 * Photos: every document can hold them (a `notePhoto` line, the file's
 * id), shown as the file's preview when it is one of `owner`'s files on
 * this device (`owner` is the entry or record the notes are of), opening its sheet; else a
 * photo-icon line. With `onAddPhoto`, writers get an add-photo button
 * that awaits it and places the returned file's photo at
 * the cursor (nothing on null).
 *
 * `fullScreen` (the entry page) adds an "Open full screen" button, readers
 * included: the same editor moves into a modal over the page, edge to edge,
 * its bar headed by the given `title` and `aside` (B-962; on the page the
 * bar has no title, the page has its heading); the button again or Escape
 * brings it back, focus on the button. The box is then half the screen tall;
 * without it, it starts about three lines high. Both grow with the text.
 *
 * Without `canWrite`, on the page, it reads as plain text: no box around it
 * (`data-note-plain`), the full-screen button alone above the text's end,
 * and "No text yet" in place of an empty document. Full screen looks the
 * same for everyone.
 */
export function LiveNotesEditor({
  label,
  initial,
  autofocus = false,
  ref,
  providers,
  onMention,
  onAdd,
  onImport,
  linkMentions = true,
  mentionPopup = true,
  fullScreen,
  notice,
  members,
  owner,
  onAddPhoto,
  ...options
}: BindNoteDocOptions & {
  label: string;
  initial: NoteDocParts;
  /** The group's providers, for mention chips and the `@` popup. Without them, chips show the typed name. */
  providers?: readonly MentionProvider[];
  /** Called with the pick's id (a provider's, or a member's user id) and its kind when a writer picks one in the `@` popup. */
  onMention?: (id: string, kind: MentionKind) => void;
  /** The group's current members, for the popup's "Members" section and their chips. Without them, no section. */
  members?: readonly MentionMember[];
  /** Adds the popup's typed name as a provider (and does any linking). Defaults to a clinician in this group. */
  onAdd?: (name: string) => Promise<MentionAddResult>;
  /** Copies a "From <group>" pick here (and does any linking). Defaults to an import into this group. */
  onImport?: (choice: MentionFromGroup, source: readonly ImportSource[]) => Promise<MentionAddResult>;
  /** Whether mention chips link to the provider's page (default true). */
  linkMentions?: boolean;
  /** Whether a writer gets the `@` popup (default true); chips show either way. */
  mentionPopup?: boolean;
  /** Put the cursor in the document on open (a writer starting a new entry). */
  autofocus?: boolean;
  ref?: Ref<LiveNotesEditorHandle>;
  /** Offer a full-screen view, headed by its `title`. */
  fullScreen?: NoteFullScreenOptions;
  /** Why something the person did here wasn't taken (a photo on a web paper): said at the frame's foot, in view. */
  notice?: string;
  /** What the notes are of, whose files its photos are. Keep it the same object between renders. */
  owner: FileOwner;
  /** Adds a photo as the owner's file: its id to place in the note, or null for none. */
  onAddPhoto?: () => Promise<string | null>;
}) {
  const t = useText(entryWords);
  const { db, documentId, groupId, canWrite, ensureSaved } = options;
  // One Y.Doc for the component's lifetime, holding what the loader read,
  // so the editor opens with the text instead of filling in afterwards.
  const [doc] = useState(() => createNoteDoc(initial));

  // Bind it to the database while mounted. Unbinding writes the last
  // keystrokes, and so does leaving the page. `ensureSaved` must be stable.
  useEffect(() => {
    const binding = bindNoteDoc(doc, { db, documentId, groupId, canWrite, ensureSaved });
    const onHide = () => void binding.flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      binding.unbind();
    };
  }, [doc, db, documentId, groupId, canWrite, ensureSaved]);

  // The role is live (`useGroup()`), so editing follows it without a remount:
  // a writer made a viewer can't type on, and back. The attributes read it
  // through a ref, because ProseMirror re-reads them on each update.
  const canWriteRef = useRef(canWrite);

  const popup = canWrite && mentionPopup && !!providers;
  const others = useOtherGroupProviders({ userId: db.userId, groupId, enabled: popup });
  const mentions = useMentionPopup({
    providers: providers ?? NO_PROVIDERS,
    enabled: popup,
    onMention,
    onAdd: onAdd ?? ((name) => createProvider(db, groupId, { type: "clinician", name })),
    others,
    onImport: onImport ?? ((choice, source) => importInto(db, groupId, choice, source)),
    members,
  });
  const photoOwner = useMemo(() => ({ groupId, owner }), [groupId, owner]);
  const targets = useMemo(
    () => ({
      groupId,
      providers: new Map((providers ?? NO_PROVIDERS).map((p) => [p.id, p])),
      members: new Map((members ?? NO_MEMBERS).map((m) => [m.userId, m])),
      links: linkMentions,
    }),
    [groupId, providers, members, linkMentions],
  );

  // The page's choice, the same for as long as the editor is mounted.
  const tall = !!fullScreen;
  const editor = useEditor({
    // Rendered in the browser only (the /app shell has no server data).
    immediatelyRender: false,
    editable: canWrite,
    autofocus: canWrite && autofocus ? "end" : false,
    extensions: [
      // Collaboration brings its own undo (Yjs-aware): StarterKit's must be off.
      StarterKit.configure({ undoRedo: false, link: false }),
      Collaboration.configure({ document: doc, field: NOTE_FRAGMENT }),
      // Always in the schema, so a document with mentions opens anywhere.
      ProviderMention.configure({ suggestion: mentions.suggestion }),
      // Always in the schema too: an editor without it deletes a placed photo for everyone.
      NotePhoto,
    ],
    editorProps: {
      attributes: () => ({
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        ...(canWriteRef.current ? {} : { "aria-readonly": "true" }),
        // Plain by CSS, from the frame: these are read only on an editor update, and the role is live.
        class: `live-notes ${textRoom(tall)} outline-none`,
      }),
    },
  });

  // A focus asked for before the editor is made (its code just arrived) waits for it.
  const wantsFocus = useRef(false);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (editor) editor.commands.focus();
        else wantsFocus.current = true;
      },
    }),
    [editor],
  );
  useEffect(() => {
    if (!editor || !wantsFocus.current) return;
    wantsFocus.current = false;
    editor.commands.focus();
  }, [editor]);

  useEffect(() => {
    canWriteRef.current = canWrite;
    if (editor && editor.isEditable !== canWrite) editor.setEditable(canWrite);
  }, [editor, canWrite]);

  // Full screen moves the frame, not the editor: its document and selection stay.
  const [full, setFull] = useState(false);
  // A note you can't edit has no box on the page.
  const plain = !canWrite && !full;
  // Read from `editor`, not the selector's argument: that is null until the first transaction after
  // the editor is made, and a document nobody touches has none. Null: no editor yet.
  const isEmpty = useEditorState({ editor, selector: () => editor?.isEmpty ?? null });
  const toggle = useRef<HTMLButtonElement>(null);
  const wasFull = useRef(false);
  useEffect(() => {
    // Back on the page: focus returns to the button that left it.
    if (wasFull.current && !full) toggle.current?.focus();
    wasFull.current = full;
  }, [full]);

  // The text box points at the open popup and its highlighted option (focus stays in the text).
  const { id: popupId, options: shown, active } = mentions.popup;
  useEffect(() => {
    const dom = editor?.isInitialized ? editor.view.dom : null;
    if (!dom) return;
    if (shown?.length) {
      dom.setAttribute("aria-controls", popupId);
      dom.setAttribute("aria-activedescendant", mentionOptionId(popupId, active));
    } else {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-activedescendant");
    }
  }, [editor, popupId, shown, active]);

  const toolbar = canWrite && editor && (
    <Toolbar editor={editor} bare={!!fullScreen} onAddPhoto={onAddPhoto} />
  );
  const frame = (
    <div
      className={plain ? undefined : full ? "bg-(--color-field) min-h-0 flex-1 overflow-y-auto" : BOX}
      data-note-plain={plain ? "" : undefined}
    >
      {fullScreen && full ? (
        // Wide: one row (title, avatars, toolbar, Exit). Phone: the toolbar on its own row below.
        <div className={`${BAR} ${SAFE_BAR} top-0 flex flex-wrap items-center gap-1`} data-note-bar="">
          <h2 className={`${TITLE_SECTION} order-1 min-w-0 flex-1 truncate px-2`}>{fullScreen.title}</h2>
          {fullScreen.aside && <div className="order-2 flex shrink-0 items-center">{fullScreen.aside}</div>}
          {toolbar && <div className="order-4 basis-full sm:order-3 sm:basis-auto">{toolbar}</div>}
          <IconButton
            ref={toggle}
            label={t("editor.exitFullScreen")}
            icon={Minimize2}
            onPress={() => setFull(false)}
            className="order-3 sm:order-4"
            data-note-full-screen-toggle=""
          />
        </div>
      ) : fullScreen ? (
        // Plain and empty (or not read yet): nothing to open.
        (!plain || isEmpty === false) && (
          <div className={`${plain ? "" : `${BAR} ${ROUNDED} `}flex items-center gap-1`} data-note-bar="">
            <div className="min-w-0 flex-1">{toolbar}</div>
            <IconButton
              ref={toggle}
              label={t("editor.openFullScreen")}
              icon={Maximize2}
              haspopup="dialog"
              onPress={() => setFull(true)}
              data-note-full-screen-toggle=""
            />
          </div>
        )
      ) : (
        toolbar
      )}
      {plain && isEmpty && <EmptyState data-note-empty="">{t("editor.empty")}</EmptyState>}
      <MentionTargets value={targets}>
        <NotePhotoOwner value={photoOwner}>
          {/* Hidden while plain and empty, never unmounted: text arriving from someone else shows. */}
          <EditorContent
            editor={editor}
            className={full ? SAFE_TEXT : TEXT_LINES}
            hidden={plain && isEmpty === true}
          />
        </NotePhotoOwner>
      </MentionTargets>
      <MentionPopup popup={mentions.popup} />
      {mentions.error && (
        <Message tone="error" className="border-base-300 border-t px-4 py-2">
          {mentions.error}
        </Message>
      )}
      {notice && (
        <Message
          tone="error"
          className="border-base-300 sticky bottom-0 border-t bg-(--color-field) px-4 py-2 wrap-anywhere"
          data-note-notice=""
        >
          {notice}
        </Message>
      )}
    </div>
  );
  if (!fullScreen) return frame;
  return (
    <NoteFullScreen
      open={full}
      title={fullScreen.title}
      onOpen={() => {
        if (!editor || !canWriteRef.current) return;
        // At once: the focus command waits for a frame, and could take the focus back after a quick close.
        editor.view.focus();
        // A frame later: the lines of the note's photos and mentions are there by then (a preview may still load).
        requestAnimationFrame(() => {
          if (!editor.isDestroyed && editor.view.hasFocus()) editor.commands.scrollIntoView();
        });
      }}
      onClose={() => setFull(false)}
    >
      {frame}
    </NoteFullScreen>
  );
}

/** The default "From <group>" pick: copy the provider into this group (no link), and mention the copy. */
const importInto = async (
  db: BindNoteDocOptions["db"],
  groupId: string,
  choice: MentionFromGroup,
  source: readonly ImportSource[],
): Promise<MentionAddResult> => {
  const res = await importProviders(db, groupId, source, [choice.id]);
  if (!res.ok) return res;
  const [result] = res.results;
  return result ? { ok: true, id: result.id } : { ok: false, error: textOf(entryWords)("mentions.gone") };
};

/** Formatting buttons. Kept small: these are working notes, not documents. */
function Toolbar({
  editor,
  bare,
  onAddPhoto,
}: {
  editor: Editor;
  /** Inside the full-screen bar, which owns the edge. */ bare: boolean;
  onAddPhoto: (() => Promise<string | null>) | undefined;
}) {
  const t = useText(entryWords);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      heading: e.isActive("heading", { level: 2 }),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
    }),
  });

  const buttons = [
    {
      key: "bold",
      label: t("editor.bold"),
      Icon: Bold,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      key: "italic",
      label: t("editor.italic"),
      Icon: Italic,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      key: "heading",
      label: t("editor.heading"),
      Icon: Heading2,
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      key: "bulletList",
      label: t("editor.bulletList"),
      Icon: List,
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: "orderedList",
      label: t("editor.orderedList"),
      Icon: ListOrdered,
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
  ] as const;

  return (
    <div
      role="toolbar"
      aria-label={t("editor.toolbar")}
      className={bare ? "flex gap-1" : `${BAR} ${ROUNDED} flex gap-1`}
    >
      {buttons.map(({ key, label, Icon, run }) => (
        <Button
          key={key}
          label={label}
          icon={Icon}
          size="sm"
          pressed={state[key]}
          // Keep the editor's selection: a toolbar tap shouldn't blur it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={run}
        />
      ))}
      {onAddPhoto && <AddPhoto editor={editor} onAddPhoto={onAddPhoto} />}
    </div>
  );
}

/**
 * Places a photo where the cursor is: awaits `onAddPhoto` (the page's picker
 * and upload), then inserts the photo with the file's id at the selection as
 * it is then (Yjs maps it through others' edits meanwhile).
 */
function AddPhoto({ editor, onAddPhoto }: { editor: Editor; onAddPhoto: () => Promise<string | null> }) {
  const t = useText(entryWords);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const id = await onAddPhoto();
      if (!id || editor.isDestroyed) return;
      editor.chain().focus().insertContent({ type: NOTE_PHOTO_NODE, attrs: { id } }).run();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      label={t("editor.addPhoto")}
      icon={ImagePlus}
      size="sm"
      // Not a toggle, but among them: the toggles' off look (outlined), so the bar reads as one set.
      variant="outlined"
      disabled={busy}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void add()}
      data-add-photo=""
    />
  );
}
