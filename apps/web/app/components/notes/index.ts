// Live documents (an entry's or a provider's notes). The editor is heavy (Tiptap): it loads
// on demand (`lazyEditor.tsx`), its read-only text showing meanwhile, so no page's first load carries it.
export { EditorAvatars } from "./EditorAvatars";
export { LiveNotesEditor } from "./lazyEditor";
export type { LiveNotesEditorHandle } from "./LiveNotesEditor";
