import type { ReactNode } from "react";

import { useEffect, useRef } from "react";

/**
 * The whole screen a scan and its review share: a native dialog, so it opens over a sheet. Escape and the back
 * gesture ask `onCancel` and close nothing by themselves, and never reach the sheet under it. `behind`: the
 * camera shows through it (app.css hides everything else while it runs); else it is a page of its own.
 * `modal`: not the whole screen but the app's modal, the size of what it holds and the width of a sheet's card,
 * the page dimmed behind it. Opened from a sheet's card (Jot) it stands in that card's place: app.css hides the
 * card while it is open, so there is one modal, never one over another. `ownFocus`: as it opens the focus is on
 * the dialog itself, not its first control, where a ring round that control would read as a choice made.
 */
export function ScanDialog({
  titleId,
  behind = false,
  modal = false,
  ownFocus = false,
  onCancel,
  children,
  ...data
}: {
  titleId: string;
  behind?: boolean;
  modal?: boolean;
  ownFocus?: boolean;
  onCancel: () => void;
  children: ReactNode;
  [attr: `data-${string}`]: string | undefined;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const own = dialog.current;
    own?.showModal();
    if (ownFocus) own?.focus();
    return () => own?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  return (
    <dialog
      {...data}
      ref={dialog}
      aria-labelledby={titleId}
      data-sheet-aside=""
      tabIndex={ownFocus ? -1 : undefined}
      data-scan-modal={modal ? "" : undefined}
      className={
        modal
          ? "text-base-content bg-base-100 rounded-box fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto overscroll-contain p-0 shadow-xl backdrop:bg-(--sheet-scrim) backdrop:backdrop-blur-[var(--sheet-blur,8px)]"
          : `text-base-content outline-none fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none p-0 backdrop:bg-transparent ${
              behind ? "bg-transparent" : "bg-base-100"
            }`
      }
      onCancel={(e) => {
        // React brings up a dialog's opened over this one too (its help): that closes itself, and no more.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onCancel();
      }}
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
    >
      {children}
    </dialog>
  );
}

/**
 * The band's one line is the scanner's most noticeable words (B-4044): 18 px, with room for two lines always,
 * so nothing under it moves when a longer line comes. The same in every scanner (`DisplayCamera`'s too).
 */
export const BAND_LINE = "min-h-[4.5rem] text-lg leading-7";
