import { expect, test } from "vitest";
import { isStamp, withoutSigner } from "./paperStamps";

test.each([
  "Vitals (Sam Reyes; 2/25/2031 2:05 PM)",
  "Signed electronically by Okafor, Lena (11/6/2030 3:12 PM)",
  "Performed: 11/6/2030",
  "DOB: 4/5/1950",
  "5/6/31, 10:15 AM Portal Name - Home",
])("%s is the paper's own stamp", (line) => expect(isStamp(line)).toBe(true));

test.each([
  "Dr. Okafor, 3/14/2031 9:45 AM",
  "MRI ordered for 3/14/2031",
  "Cast check (bring your boot) 3/14/2031 2:05 PM",
])("%s is no stamp", (line) => expect(isStamp(line)).toBe(false));

test("a condition loses the provider printed after it, and no word of its own", () => {
  expect(withoutSigner("Knee sprain (S83.9) Okafor, MD Lena")).toEqual({
    text: "Knee sprain (S83.9)",
    first: "Lena",
  });
  expect(withoutSigner("High blood pressure Varga, ARNP").text).toBe("High blood pressure");
  expect(withoutSigner("Anemia, chronic").text).toBe("Anemia, chronic");
});

test.each([
  ["Anemia Dr. Ola Fenn", "Anemia"],
  ["Gout Okafor, Lena MD", "Gout"],
  ["Anemia Varga, ARNP", "Anemia"],
  ["Anemia Dr. Ola B. Fenn", "Anemia"],
  ["Hypertension Lena Okafor, MD", "Hypertension"],
  ["Hypertension Lena B. Okafor MD", "Hypertension"],
  ["Hypertension Okafor, MD", "Hypertension"],
  ["Type 2 Diabetes Okafor, MD", "Type 2 Diabetes"],
  ["COPD Lena Okafor, MD", "COPD"],
  ["High Blood Pressure Lena Okafor, MD", "High Blood Pressure"],
  ["Type 2 Diabetes Mellitus Lena Okafor, MD", "Type 2 Diabetes Mellitus"],
  ["Lupus Okafor, MD", "Lupus"],
  ["Hepatitis C Lena Okafor, MD", "Hepatitis C"],
  ["HYPERTENSION LENA OKAFOR, MD", "HYPERTENSION"],
  ["COPD LENA OKAFOR, MD", "COPD"],
  ["Hypertension JO Okafor, MD", "Hypertension"],
  // A surname that is a part of the body too, behind a first name.
  ["Hypertension Lena Hand, MD", "Hypertension"],
  ["Hypertension Eric Hand, MD", "Hypertension"],
  ["Hypertension Mary Head, MD", "Hypertension"],
  ["Hypertension Ted Hand, MD", "Hypertension"],
  ["Hypertension Skylar Hand, MD", "Hypertension"],
  ["Hypertension Anwar Foot, MD", "Hypertension"],
  // An illness's letters behind what tells them from a name's.
  ["Type 2 DM Lena Okafor, MD", "Type 2 DM"],
  ["HTN DM Okafor, MD", "HTN DM"],
  ["CABG Lena Okafor, MD", "CABG"],
])("%s is %s alone", (line, text) => {
  const signed = withoutSigner(line);
  expect(signed.text).toBe(text);
  expect(signed.unsure).toBeUndefined();
});

test.each([
  "Peripheral Artery Disease, PA",
  "Acute Otitis, OD",
  "Dry Eye Lena Okafor, MD",
  "Arthritis Knee Okafor, MD",
  "Osteoarthritis Hip Okafor MD",
  "Fracture Left Wrist, PA",
  "Hypertension Head, MD",
  "Arthritis Rheumatoid Knee, PA",
  "Fracture Radius Hand, MD",
  "Cellulitis Dorsum Hand, MD",
  "Cancer Cecum Colon, MD",
])("%s is left whole, in doubt", (line) => expect(withoutSigner(line)).toEqual({ text: line, unsure: true }));
