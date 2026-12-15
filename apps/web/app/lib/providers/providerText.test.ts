import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { mentionChoices } from "./mentionOptions";
import { chosenLabel, pickerOptions } from "./providerPicker";
import { providerDescription } from "./providerText";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
const past = {
  id: "p1",
  type: "pharmacy" as const,
  name: "Corner Pharmacy",
  specialty: null,
  practiceId: null,
  status: "past" as const,
  isPrimary: false,
  deletedAt: null,
};

describe("the pickers' words", () => {
  it("say what a provider is, in English without words", () => {
    expect(providerDescription(past, "Harbor Clinic")).toBe("Pharmacy · Harbor Clinic · Past");
    expect(providerDescription(past, null, SPANISH)).toBe("Farmacia · Anterior");
  });

  it("reach each picker's choices", () => {
    expect(pickerOptions([past], () => true, "", {}, SPANISH)[0]?.description).toBe("Farmacia · Anterior");
    expect(chosenLabel("Ana", { isNew: true })).toBe("Ana (new)");
    expect(chosenLabel("Ana", { deleted: true })).toBe("Removed provider");
    expect(chosenLabel("Ana", { deleted: true }, SPANISH)).toBe("Profesional de salud eliminado");
    const lou = { id: "g2", name: "Lou", providers: [{ ...past, id: "p2", name: "Corner Lab" }] };
    expect(
      mentionChoices([past], "corner", { canAdd: true, others: [lou as never] }, SPANISH).map((c) =>
        c.kind === "fromGroup" ? [c.heading, c.description] : c.label,
      ),
    ).toEqual([
      "Corner Pharmacy",
      ["De Lou", "Farmacia · Anterior"],
      "Agregar “corner” como profesional de salud",
    ]);
  });
});
