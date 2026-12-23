import { ORPCError } from "@orpc/client";
import { timeZoneZSchema } from "@caretook/data/schema";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { errorText, messageText } from "./errorText";
import { applyLanguage } from "./language";

beforeAll(async () => {
  await applyLanguage("es");
  await applyLanguage("en");
});

const refused = (code: string, message: string) =>
  new ORPCError("CONFLICT", { status: 409, message, data: { code } });

describe("errorText", () => {
  it("is a known code's words in Spanish, whatever its message", () => {
    const e = refused("medicationPassService:nameTaken", "worded otherwise");
    expect(errorText(e, "es")).toBe("Otra ronda ya tiene ese nombre");
    expect(errorText(e, "en")).toBe("worded otherwise");
  });

  it("is the server's message for a code it doesn't know", () => {
    expect(errorText(refused("newService:newCode", "Not known yet"), "es")).toBe("Not known yet");
  });

  it("is the generic line for a 500, in the language asked for", () => {
    const e = new ORPCError("INTERNAL_SERVER_ERROR", { message: "boom" });
    expect(errorText(e, "es")).toBe("Algo salió mal");
    expect(errorText(e, "en")).toBe("Something went wrong");
  });
});

describe("messageText", () => {
  const unknownZone = timeZoneZSchema.safeParse("Nowhere").error?.issues[0]?.message ?? "";

  it("is a schema's message in Spanish, and as it is in English", () => {
    expect(messageText(unknownZone, "es")).toBe("Zona horaria desconocida");
    expect(messageText(unknownZone, "en")).toBe("Unknown time zone");
  });

  it("knows a limit's message, with its number", () => {
    expect(messageText("Too big: expected string to have <=3 characters", "es")).toBe(
      "3 caracteres como máximo",
    );
    // English has no catalog loaded to find it in.
    expect(messageText("Too big: expected string to have <=1000 characters", "en")).toBe(
      "Keep this to 1,000 characters or fewer",
    );
  });

  it("writes the words inside a message in the language too", () => {
    const names = "Baclofen and Insulin are also given at other times. Take out those times first.";
    expect(messageText(names, "es")).toBe(
      "Baclofen e Insulin también se dan a otras horas. Primero quita esas horas.",
    );
    expect(messageText("Weight: that's unusual. Double-check it before saving.", "es")).toBe(
      "Peso: es un valor poco común. Revísalo antes de guardar.",
    );
  });

  it("leaves a message it doesn't know", () => {
    expect(messageText("Something new", "es")).toBe("Something new");
  });

  it("stays English until the language's text is here", async () => {
    vi.resetModules();
    const fresh = await import("./errorText");
    const { applyLanguage: apply } = await import("./language");
    expect(fresh.messageText("Unknown time zone", "es")).toBe("Unknown time zone");
    await apply("es");
    expect(fresh.messageText("Unknown time zone", "es")).toBe("Zona horaria desconocida");
    expect(fresh.messageText("Unknown time zone")).toBe("Zona horaria desconocida");
    await apply("en");
    expect(fresh.messageText("Unknown time zone")).toBe("Unknown time zone");
  });
});
