// The note editor's frame, shared with what stands in for it while its code loads (NotePreview).

/** The bar above the text: the toolbar, and the full-screen button. */
export const BAR = "border-base-300 bg-(--color-field)/95 sticky z-10 border-b p-1 backdrop-blur";

/** On the page: the bar's corners, and it sticks under the /app header (full screen fills the screen, square, at its top). */
export const ROUNDED = "rounded-t-box top-(--app-header-h)";

/** The box a writer types in, on the page. */
export const BOX = "bg-(--color-field) rounded-box border border-(--color-field-border)";

/** On the page: the box takes the column, its lines (and photos) stop where they read well (`--text-cap`, as `TEXT_CAP`). */
export const TEXT_LINES = "[&_.live-notes>*]:max-w-(--text-cap)";

/** The text's own padding, and no room at all while plain. */
const TEXT_ROOM = "px-4 py-3 in-data-note-plain:min-h-0 in-data-note-plain:p-0";

/**
 * The text's room, the editor's and its stand-in's alike: `tall` (where the
 * editor offers full screen, the entry page) half the screen, else about
 * three lines. Either grows with the text.
 */
export const textRoom = (tall: boolean) => `${tall ? "min-h-[50vh]" : "min-h-24"} ${TEXT_ROOM}`;
