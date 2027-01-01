/** What the person types in: a tick or a button that has focus holds no half-typed word. */
const TYPED_IN =
  "textarea, select, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=file], [type=button])";

/** Waits until no field of the check has focus, so a word half typed and the keyboard stay; or until it is `left`. */
export const fieldsLeft = (left: AbortSignal) =>
  new Promise<void>((done) => {
    const typing = () => !!document.activeElement?.matches(TYPED_IN);
    if (left.aborted || !typing()) return done();
    const look = () => {
      // The next field has focus only once this one's leaving is over.
      setTimeout(() => {
        if (!left.aborted && typing()) return;
        document.removeEventListener("focusout", look);
        left.removeEventListener("abort", look);
        done();
      });
    };
    document.addEventListener("focusout", look);
    left.addEventListener("abort", look);
  });
