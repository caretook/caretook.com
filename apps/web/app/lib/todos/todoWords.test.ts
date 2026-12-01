import type { LinkCandidate } from "./linkOptions";

import { ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { todoPickerOptions } from "./entryTodoPicker";
import { linkOptions, linkTypeChips } from "./linkOptions";
import { emptyTodosText } from "./todoList";
import { todoStripText } from "./todoStrip";
import { todoViewSection } from "./todoView";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
const ZONE = "America/Los_Angeles";
const NOW = new Date("2026-11-20T20:00:00Z");

describe("the todo list's and the box's words, in English and Spanish", () => {
  it("counts what else the strip has: none, one, several and many", () => {
    const line = (more: number, words = ENGLISH) => {
      const { rest, text } = todoStripText(
        { state: "overdue", todo: { title: "Call Sam & Co" }, more },
        words,
      );
      return [rest, text];
    };
    expect(line(0)).toEqual([null, "Overdue: Call Sam & Co"]);
    expect(line(0, SPANISH)).toEqual([null, "Vencida: Call Sam & Co"]);
    expect(line(1)).toEqual(["+1 more", "Overdue: Call Sam & Co · +1 more"]);
    expect(line(1, SPANISH)).toEqual(["+1 más", "Vencida: Call Sam & Co · +1 más"]);
    expect(line(3)).toEqual(["+3 more", "Overdue: Call Sam & Co · +3 more"]);
    expect(line(3, SPANISH)).toEqual(["+3 más", "Vencida: Call Sam & Co · +3 más"]);
    expect(line(1_000_000, SPANISH)[0]).toBe("+1000000 más");
  });

  it("says an empty list in one sentence, whatever is on", () => {
    expect(emptyTodosText("mine", " fax ", "Urgent")).toBe(
      "Nothing assigned to you tagged “Urgent” matching “fax”.",
    );
    expect(emptyTodosText("mine", "fax", "Urgent", SPANISH)).toBe(
      "No tienes tareas asignadas con la etiqueta “Urgent” que coincidan con “fax”.",
    );
    expect(emptyTodosText("everyone", "", "Urgent")).toBe("No open todos tagged “Urgent”.");
    expect(emptyTodosText("unassigned", "", null, SPANISH)).toBe("No hay tareas que necesiten a alguien.");
  });

  it("labels the view, the types, the choices and when a todo is due", () => {
    expect(todoViewSection("?subtasks=own", undefined, SPANISH).chipLabel).not.toBe("Subtasks on their own");
    expect(linkTypeChips(SPANISH).map((c) => c.label)).toEqual([
      "Todos",
      "Profesionales",
      "Eventos",
      "Medicamentos",
      "Notas",
    ]);
    const candidates: LinkCandidate[] = [
      { type: "medication", id: "m", medication: { name: "Lisinopril", strength: null, status: "stopped" } },
      { type: "note", id: "n", note: { kind: "note", title: null, occurredAt: NOW.toISOString(), text: "" } },
    ];
    expect(linkOptions(candidates, NOW, { timeZone: ZONE }, SPANISH)).toMatchObject([
      { label: "Lisinopril", description: "Suspendido" },
      { label: "Nota", description: "Hoy" },
    ]);
    const todo = {
      id: "t",
      title: "Call",
      dueOn: null,
      dueTime: null,
      doneAt: null,
      deletedAt: null,
      createdAt: NOW.toISOString(),
      assigneeId: null,
      assigneeName: null,
    } as unknown as Parameters<typeof todoPickerOptions>[0][number];
    expect(todoPickerOptions([todo], new Set(), "", NOW, ZONE, 1, SPANISH)[0]?.description).toBe(
      "Sin fecha de vencimiento",
    );
  });
});
