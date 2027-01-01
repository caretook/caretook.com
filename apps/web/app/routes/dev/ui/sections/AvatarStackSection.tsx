import { AvatarStack } from "~/components/ui";
import { Example } from "@caretook/ui/gallery";

const PEOPLE = [
  { id: "1", name: "Rosa Delgado" },
  { id: "2", name: "Mark Cole" },
  { id: "3", name: "Jo Rivera" },
  { id: "4", name: "Ana Lima" },
  { id: "5", email: "kit@example.com" },
];

const SIZES = ["xs", "row", "sm", "md", "lg"] as const;

export function AvatarStackSection() {
  return (
    <>
      <Example label="Close together, with a count past the max">
        <AvatarStack label="Editing now" people={PEOPLE.slice(0, 2)} />
        <AvatarStack label="Members" people={PEOPLE} max={3} />
      </Example>
      <Example label="Every size: initials are never covered, wide ones too">
        {SIZES.map((size) => (
          <AvatarStack key={size} label={`Members, ${size}`} people={PEOPLE} max={3} size={size} />
        ))}
      </Example>
    </>
  );
}
