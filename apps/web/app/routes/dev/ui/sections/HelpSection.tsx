import { useState } from "react";
import { Button, HelpButton, HelpPanel, Sheet, useHelp } from "~/components/ui";
import { Example } from "../Example";

function About() {
  const help = useHelp();
  return (
    <div className="w-full">
      <div className="flex min-h-11 items-center gap-2">
        <span className="text-sm font-semibold">Water</span>
        <HelpButton label="About water" help={help} />
      </div>
      <HelpPanel help={help} title="About water">
        <p className="text-muted text-sm">Count each full glass Grandma Rosa drinks.</p>
      </HelpPanel>
    </div>
  );
}

export function HelpSection() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Example label="On a page: a dialog">
        <About />
      </Example>
      <Example label="In a sheet: unfolds in place">
        <Button onClick={() => setOpen(true)}>Open the sheet with help</Button>
        <Sheet isOpen={open} onOpenChange={setOpen} title="Log water">
          <About />
        </Sheet>
      </Example>
    </>
  );
}
