import { useState } from "react";
import { Button, ConfirmDialog } from "~/components/ui";
import { TypedConfirmDialog } from "~/components/ui/typed";
import { Example } from "../Example";

export function ConfirmDialogSection() {
  const [open, setOpen] = useState<"delete" | "copy" | "typed" | null>(null);
  return (
    <Example label="Destructive (solid red), plain, and typed (can't be undone)">
      <Button variant="dangerQuiet" onClick={() => setOpen("delete")}>
        Delete note…
      </Button>
      <Button onClick={() => setOpen("copy")}>Copy to another group…</Button>
      <Button variant="dangerQuiet" onClick={() => setOpen("typed")}>
        Delete care group…
      </Button>
      <ConfirmDialog
        open={open === "delete"}
        title="Delete this note?"
        message="It goes for everyone in the group."
        confirmLabel="Delete"
        onConfirm={() => setOpen(null)}
        onClose={() => setOpen(null)}
      />
      <ConfirmDialog
        open={open === "copy"}
        title="Copy Dr. Lena Okafor?"
        confirmLabel="Copy"
        confirmVariant="primary"
        onConfirm={() => setOpen(null)}
        onClose={() => setOpen(null)}
      />
      <TypedConfirmDialog
        open={open === "typed"}
        title="Delete Okafor Family?"
        message="Everything in this care group is removed for every member. This can't be undone."
        confirmLabel="Delete care group"
        typed={{ label: "Type Okafor Family to confirm", matches: (text) => text.trim() === "Okafor Family" }}
        onConfirm={() => setOpen(null)}
        onClose={() => setOpen(null)}
      />
    </Example>
  );
}
