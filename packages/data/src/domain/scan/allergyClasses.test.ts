import { describe, expect, it } from "vitest";
import { allergyClassMembers, allergyRelatives } from "./allergyClasses";

describe("the kinds of medicine a line under allergies names", () => {
  it.each([
    ["No allergy to penicillins"],
    ["Denies NSAIDs"],
    ["Sin alergia a penicilinas"],
    ["Niega alergia a opioides"],
    ["Ninguna reacción a estatinas"],
    ["Alergias: ninguna"],
    ["No penicillin allergy"],
    ["Allergies: no allergy to statins"],
    ["Patient denies penicillin allergy"],
    ["No allergic reaction to penicillin"],
    ["Denies penicillin allergy"],
    ["No known drug allergies"],
    ["No known allergies to penicillins or NSAIDs"],
    ["Denies any allergy to statins"],
    ["Sin alergias conocidas a las penicilinas"],
    ["Aire acondicionado, polvo"],
    ["Para el dolor"],
  ])("%j names none", (line) => {
    expect(allergyClassMembers(line).size).toBe(0);
  });

  // A denial is of what stands in its own clause; in doubt the kind still holds.
  it.each([
    ["Allergies: statins (muscle pain; denies rash)", "atorvastatin"],
    ["Allergies: statins, no known food allergies", "atorvastatin"],
    ["Statins no known food allergies", "atorvastatin"],
    ["Statins - no other reactions", "atorvastatin"],
    ["No known food allergies. Statins: muscle pain", "atorvastatin"],
    ["No known drug allergies except penicillin", "amoxicillin"],
    ["No food allergies but NSAIDs cause hives", "ibuprofen"],
    ["No allergy to penicillins, statins cause muscle pain", "atorvastatin"],
    ["Denies rash with penicillins", "amoxicillin"],
    ["Alergias: estatinas (niega erupción)", "atorvastatin"],
    ["Sin alergias a alimentos, penicilina: ronchas", "amoxicillin"],
    ["Sin alergias conocidas salvo penicilina", "amoxicillin"],
    ["Alergia a alimentos: no Alergia a penicilina: sí", "amoxicillin"],
    ["Food allergy: no Penicillin allergy: yes", "amoxicillin"],
    ["Food allergy - no Penicillin allergy - yes", "amoxicillin"],
    ["Latex allergy: no / Penicillin allergy: yes", "amoxicillin"],
    ["Food allergy: denies Penicillin: hives", "amoxicillin"],
    ["No penicilina alérgico", "amoxicillin"],
    ["No penicillin allergic", "amoxicillin"],
    ["NO NSAIDS ALLERGIC REACTION", "ibuprofen"],
    ["No statins reaction muscle pain", "atorvastatin"],
    ["No known drug allergies / penicillin - rash", "amoxicillin"],
    ["No known allergies penicillin rash", "amoxicillin"],
    ["Sin alergias / penicilina: ronchas", "amoxicillin"],
    ["No penicilina alergia", "amoxicillin"],
    ["NO AINES ALERGIA", "ibuprofen"],
    ["No penicilina alergia a penicilina", "amoxicillin"],
    ["No penicilina alergia a sulfas", "amoxicillin"],
    ["No alergia a penicilina? Sí", "amoxicillin"],
    ["No alergia a penicilina antes, ahora ronchas", "amoxicillin"],
    ["No penicillin sensitivity rash", "amoxicillin"],
    ["No reaction to statins until 2020", "atorvastatin"],
    ["No allergy to penicillin until 2019", "amoxicillin"],
    ["No penicillin allergy test yet", "amoxicillin"],
    ["Pt no penicillin allergy hives", "amoxicillin"],
  ])("%j still names a kind", (line, member) => {
    expect(allergyClassMembers(line)).toContain(member);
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

// What the FDA's classes add to the kinds, and what only a label names.
it.each([
  ["cephalosporins", ["ceftaroline", "cefprozil"]],
  ["sulfa", ["sulfacetamide", "mafenide"]],
  ["quinolones", ["gatifloxacin", "levofloxacin"]],
  ["macrolides", ["fidaxomicin"]],
  ["ARBs", ["sparsentan", "eprosartan"]],
  ["sulfonylureas", ["glibenclamide", "tolbutamide"]],
  ["opioids", ["butorphanol", "nalbuphine", "pentazocine"]],
])("%j holds %j", (line, members) => {
  expect([...allergyClassMembers(line)]).toEqual(expect.arrayContaining(members));
});

describe("allergyRelatives", () => {
  it("holds every penicillin and cephalosporin among the beta-lactams", () => {
    const all = allergyRelatives("Beta-lactams", []);
    for (const kind of ["penicillins", "cephalosporins"])
      for (const member of allergyClassMembers(kind)) expect(all).toContain(member);
  });
});
