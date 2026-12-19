import { Button, DayField, unfinishedDay } from "~/components/ui";
import { Example } from "../Example";

export function DayFieldSection() {
  return (
    <>
      <Example label="A day, checked on Save">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            unfinishedDay(e.currentTarget);
          }}
        >
          <DayField label="Started on" name="startedOn" defaultValue="2027-06-09" />
          <Button type="submit">Save</Button>
        </form>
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
