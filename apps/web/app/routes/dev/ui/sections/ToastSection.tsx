import { Button, toast } from "~/components/ui";
import { Example } from "../Example";

// The shared toasts (B-669): the newest three, stacked; the rest wait behind them.
export function ToastSection() {
  return (
    <>
      <Example label="A finished action, with Undo (20 s)">
        <Button onClick={() => toast({ message: "Note deleted", undo: () => {} })}>Undo toast</Button>
      </Example>
      <Example label="Background news, an action and no time limit">
        <Button
          onClick={() =>
            toast({
              message: "A new version is ready",
              action: { label: "Reload", onAction: () => {} },
              timeout: null,
            })
          }
        >
          Reload toast
        </Button>
      </Example>
      <Example label="A message alone (10 s)">
        <Button onClick={() => toast({ message: "Saved to this device" })}>Plain toast</Button>
      </Example>
    </>
  );
}
