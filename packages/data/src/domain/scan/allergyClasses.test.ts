import { describe, expect, it } from "vitest";
import { allergyClassMembers } from "./allergyClasses";

describe("the kinds of medicine a line under allergies names", () => {
  it.each([
    ["No allergy to penicillins"],
    ["Denies NSAIDs"],
    ["Sin alergia a penicilinas"],
    ["Niega alergia a opioides"],
    ["Ninguna reacción a estatinas"],
    ["Alergias: ninguna"],
    ["Aire acondicionado, polvo"],
    ["Para el dolor"],
  ])("%j names none", (line) => {
    expect(allergyClassMembers(line).size).toBe(0);
  });

  // Every kind, by each language's name: the same medicines.
  it.each([
    ["ACE inhibitors", "inhibidores de la ECA"],
    ["ACE inhibitors", "inhibidor de la enzima convertidora de angiotensina"],
    ["ACE inhibitors", "IECA"],
    ["ARBs", "ARA-II"],
    ["ARBs", "bloqueadores de los receptores de angiotensina"],
    ["ARBs", "antagonistas del receptor de la angiotensina II"],
    ["statins", "estatinas"],
    ["penicillins", "Penicilina"],
    ["cephalosporins", "cefalosporinas"],
    ["sulfa", "sulfamidas"],
    ["macrolides", "macrólidos"],
    ["fluoroquinolones", "fluoroquinolonas"],
    ["tetracyclines", "tetraciclinas"],
    ["NSAIDs", "antiinflamatorios no esteroideos"],
    ["NSAIDs", "AINE"],
    ["opioids", "opiáceos"],
    ["sulfonylureas", "sulfonilureas"],
  ])("%j and %j are one kind", (english, spanish) => {
    expect(allergyClassMembers(spanish).size).toBeGreaterThan(0);
    expect(allergyClassMembers(spanish)).toEqual(allergyClassMembers(english));
  });
});
