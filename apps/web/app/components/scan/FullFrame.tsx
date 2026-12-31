import type { ReactNode } from "react";

import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { Button } from "~/components/ui";
import { MarksOver } from "~/lib/native/systemBars";

type DataHooks = { [attr: `data-${string}`]: string | undefined };

/**
 * What a tap enlarges, over the whole screen, on black or on the app's own page (`onPage`): a photo (`PhotoFull`), a drawing of the how-to
 * (`ScanStartGuide`). A native dialog, so it opens over whatever it was tapped in and leaves that as it was; its
 * X and Escape close it, and with `tapCloses` a tap anywhere. The place that was tapped has the focus again after.
 */
export function FullFrame({
  label,
  close,
  tapCloses = false,
  onPage = false,
  onClose,
  children,
  ...data
}: {
  /** What it shows, for a screen reader. */
  label: string;
  /** The close button's name. */
  close: string;
  /** Only where a tap does nothing else. */
  tapCloses?: boolean;
  /** For paper (a PDF's pages): the phone's clock over it stays readable in either theme. */
  onPage?: boolean;
  onClose: () => void;
  children: ReactNode;
} & DataHooks) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Closed while it still stands in the page: only then does the browser give the focus back.
  useLayoutEffect(() => {
    const own = dialog.current;
    own?.showModal();
    return () => own?.close();
  }, []);
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- a tap anywhere is one more way out; the keyboard has the X and Escape
    <dialog
      {...data}
      ref={dialog}
      aria-label={label}
      className={`fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none p-0 ${onPage ? "bg-base-200 text-base-content" : "bg-black backdrop:bg-black"}`}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onClick={tapCloses ? onClose : undefined}
    >
      {!onPage && <MarksOver ground="dark" atFoot />}
      {children}
      <Button
        variant="ghost"
        icon={X}
        label={close}
        className={`absolute end-2 top-[max(env(safe-area-inset-top),0.5rem)] size-11 ${onPage ? "" : "bg-base-100/90"}`}
        data-scan-photo-close=""
        onClick={onClose}
      />
    </dialog>
  );
}
