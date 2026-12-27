import { expect, it } from "vitest";
import { saysAsNeeded } from "./directionsWords";

it("tells a medicine taken as needed wherever its directions say so, in both languages", () => {
  for (const said of [
    "Take 1 tab p.o. q6h prn",
    "Take 1 tablet p.o. every 4-6 hours as needed for pain",
    "Take 1 tsp. every 4 to 6 hours as needed",
    "Take 1 tablet by mouth every 4-6 hours. As needed for pain.",
    "Take 1 tablet by mouth every 4 to 6 hours. Take as needed for pain.",
    "Tomar 1 tableta cada 6 horas según necesidad",
    "Tomar 1 tableta cada 6 horas si necesita",
    "Take 1 tablet every 8 hours as required for pain",
    "Tomar 1 tableta según se necesite",
    "Tomar 1 tableta si lo necesita",
    "Take 1 to 2 tablets every 4 to 6 hours when required for pain",
    "Take 1 tablet by mouth every 6 hours if necessary",
    "Take 1 tablet every 4 hours as-needed",
    "Tome 1 tableta cada 6 horas en caso de ser necesario",
    "Tome 1 tableta cada 6 horas de ser necesario",
    "Tome 1 tableta cada 6 horas si tiene dolor",
    "Tome 1 tableta cada 6 horas como sea necesario",
    "Tome 1 tableta cada 6 horas según sea necesario para el dolor".normalize("NFD"),
  ])
    expect(saysAsNeeded(said), said).toBe(true);
  for (const said of [
    "Take 1 tablet four times a day",
    "Tomar 1 tableta cuatro veces al día para el dolor",
    "Tome 1 tableta dos veces al día. Suspenda si tiene vómitos",
  ])
    expect(saysAsNeeded(said), said).toBe(false);
});
