import { Button, unfinishedDay } from "~/components/ui";
import { DayField } from "~/components/ui/date";
import { Example } from "../Example";

export function DayFieldSection() {
  return (
    <>
      <Example label="A day, checked on Save">
        <form
          noValidate
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            unfinishedDay(e.currentTarget);
          }}
        >
          <DayField label="Started on" name="startedOn" defaultValue="2027-06-09" />
          <DayField label="Last filled" name="lastFilledOn" />
          <Button type="submit">Save</Button>
        </form>
      </Example>
      <Example label="Required, from a first day on">
        <DayField label="Last day" name="until" defaultValue="2027-09-08" min="2027-06-09" required />
      </Example>
      <Example label="With help and an error">
        <DayField
          label="Stopped on"
          name="stoppedOn"
          help="Leave empty if you don't know the date."
          error="It can't stop before it started."
        />
      </Example>
    </>
  );
}
