import { Plus, Contact } from "lucide-react";
import { EmptyState } from "../../index";
import { Example } from "../Example";

export function EmptyStateSection() {
  return (
    <>
      <Example label="A quiet line">
        <EmptyState>No one is waiting.</EmptyState>
      </Example>
      <Example label="With an action (a link or a button)">
        <EmptyState action={{ label: "Add a contact", to: "/dev/ui", icon: Plus }}>
          No contacts yet.
        </EmptyState>
        <EmptyState action={{ label: "Invite someone", onAction: () => undefined }}>
          No invites yet.
        </EmptyState>
      </Example>
      <Example label="A section's main list (its icon and accent)">
        <EmptyState icon={Contact} accent="lime" action={{ label: "Add a contact", to: "/dev/ui" }}>
          No contacts yet.
        </EmptyState>
      </Example>
    </>
  );
}
