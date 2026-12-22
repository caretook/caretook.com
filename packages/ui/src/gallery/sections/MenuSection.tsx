import { ArrowUpDown, EllipsisVertical, Pencil, Pill, Plus, Trash2, Utensils } from "lucide-react";
import { useState } from "react";
import { CIRCLE, Menu, SEPARATOR } from "../../index";
import { Example } from "../Example";

export function MenuSection() {
  const [sort, setSort] = useState("newest");
  return (
    <>
      <Example label="Actions, a separator and a danger item">
        <Menu
          label="Note actions"
          title="Note actions"
          variant="ghost"
          size="sm"
          shape="square"
          className={CIRCLE}
          items={[
            { id: "edit", label: "Edit", icon: Pencil, onAction: () => undefined },
            SEPARATOR,
            { id: "delete", label: "Delete", icon: Trash2, tone: "danger", onAction: () => undefined },
          ]}
        >
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </Menu>
      </Example>
      <Example label="Kinds of record, each its colour chip">
        <Menu
          label="Add"
          variant="outlined"
          size="sm"
          shape="square"
          items={[
            {
              id: "dose",
              label: "Dose",
              icon: Pill,
              chip: { accent: "teal", look: "solid" },
              onAction: () => undefined,
            },
            {
              id: "meal",
              label: "Meal",
              icon: Utensils,
              chip: { accent: "lime", look: "solid" },
              onAction: () => undefined,
            },
          ]}
        >
          <Plus className="size-4" aria-hidden="true" />
        </Menu>
      </Example>
      <Example label="A section with single selection">
        <Menu
          label="Sort"
          title="Sort"
          variant="ghost"
          size="sm"
          shape="square"
          className={CIRCLE}
          items={[
            {
              type: "section",
              id: "sort",
              title: "Sort by",
              selection: { selected: sort, onChange: setSort },
              items: [
                { id: "newest", label: "Newest first" },
                { id: "oldest", label: "Oldest first" },
              ],
            },
          ]}
        >
          <ArrowUpDown className="size-4" aria-hidden="true" />
        </Menu>
      </Example>
    </>
  );
}
