import type { ReactNode } from "react";

import { createContext, useCallback, useContext, useId, useRef, useState } from "react";
import { CircleQuestionMark } from "lucide-react";
import { Button } from "./Button";
import { Collapse } from "./Collapse";
import { IconButton } from "./IconButton";
import { useShowModal } from "./useShowModal";
import { useKitText } from "./kitWords";

type DataHooks = { [attr: `data-${string}`]: string | undefined };

/** True inside a `Sheet`, which provides it: help unfolds there, as a dialog never goes over a sheet. */
export const InSheet = createContext(false);

/**
 * One piece of help's state, for `HelpButton` and `HelpPanel`. It may be held
 * anywhere, above the `Sheet` too: the two find out where they are themselves.
 */
export function useHelp() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = useCallback(() => setOpen((was) => !was), []);
  const close = useCallback(() => setOpen(false), []);
  return { open, toggle, close, id };
}
export type Help = ReturnType<typeof useHelp>;

/**
 * The one help control, a circled ?, named by `label`. In a sheet it opens and
 * closes its help in place (`aria-expanded`); on a page it opens a dialog.
 * `inPlace` says which, for a caller whose panel sits in the page too.
 */
export function HelpButton({
  label,
  help,
  inPlace,
  className,
  ...data
}: {
  label: string;
  help: Pick<Help, "open" | "toggle" | "id">;
  inPlace?: boolean;
  /** Classes for the button. */
  className?: string;
} & DataHooks) {
  const inSheet = useContext(InSheet);
  const unfolds = inPlace ?? inSheet;
  return (
    <IconButton
      label={label}
      icon={CircleQuestionMark}
      onPress={help.toggle}
      expanded={unfolds ? help.open : undefined}
      controls={unfolds && help.open ? help.id : undefined}
      haspopup={unfolds ? undefined : "dialog"}
      hitArea
      className={className}
      {...data}
    />
  );
}

/**
 * The help a `HelpButton` opens. In a sheet, a region that slides open where
 * it is, a group named by `title`; Escape stays the sheet's. On a page, a
 * native modal <dialog> headed by `title`, with Done: Escape closes it, and
 * closing puts focus back on the ? (the browser does).
 */
export function HelpPanel({
  help,
  title,
  className,
  children,
  ...data
}: {
  help: Pick<Help, "open" | "close" | "id">;
  title: string;
  /** Classes for what opens: the region in a sheet, the dialog's box on a page. */
  className?: string;
  children: ReactNode;
} & DataHooks) {
  if (useContext(InSheet))
    return (
      <Collapse {...data} open={help.open} id={help.id} className={className}>
        <div role="group" aria-label={title}>
          {children}
        </div>
      </Collapse>
    );
  return (
    <HelpDialog {...data} open={help.open} onClose={help.close} title={title} className={className}>
      {children}
    </HelpDialog>
  );
}

function HelpDialog({
  open,
  onClose,
  title,
  className = "",
  children,
  ...data
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  className?: string;
  children: ReactNode;
} & DataHooks) {
  const words = useKitText();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const ownClose = useShowModal(ref, open);
  return (
    <dialog
      {...data}
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onClose={() => {
        if (ownClose() && open) return;
        onClose();
      }}
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
    >
      <div className={`modal-box ${className}`.trim()}>
        <h2 id={titleId} className="mb-3 text-lg font-semibold">
          {title}
        </h2>
        {children}
        <div className="modal-action flex-wrap">
          {/* Closing the <dialog> runs onClose, as Escape does. */}
          <Button onClick={() => ref.current?.close()}>{words.done}</Button>
        </div>
      </div>
    </dialog>
  );
}
