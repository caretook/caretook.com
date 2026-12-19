import { Plus } from "lucide-react";
import { Button, FormRow } from "~/components/ui";
import { Example } from "../Example";

const add = <Button variant="outlined" size="sm" icon={Plus} label="Add a file" />;

export function FormRowSection() {
  return (
    <>
      <Example label="Nothing yet: None, with its control">
        <div className="w-full">
          <FormRow title="Files" none="None" control={add} />
        </div>
      </Example>
      <Example label="Holding something">
        <div className="w-full">
          <FormRow title="Files" control={add}>
            <span className="text-sm">Fictional insurance card</span>
          </FormRow>
        </div>
      </Example>
      <Example label="For whoever can't act: no control">
        <div className="w-full">
          <FormRow title="Tags" none="None" />
        </div>
      </Example>
    </>
  );
}
