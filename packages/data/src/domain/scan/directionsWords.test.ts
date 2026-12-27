import { expect, it } from "vitest";
import { saysAsNeeded } from "./directionsWords";

it("tells a medicine taken as needed by its dose's own sentence, in both languages", () => {
  for (const said of [
    "Take 1 tablet every 4-6 hours as needed for pain",
    "TAKE 1 TAB. EVERY 8 HOURS AS REQUIRED FOR PAIN.",
    "1 tab PO q6h PRN",
    "Tomar 1 tableta cada 6 horas si es necesario",
    "Tomar 1 tableta según se necesite",
  ])
    expect(saysAsNeeded(said), said).toBe(true);
  for (const said of [
    "Take 1 tablet four times a day. Take with food if needed",
    "Tomar 1 tableta cuatro veces al día. Repetir si es necesario",
  ])
    expect(saysAsNeeded(said), said).toBe(false);
});
