import { expect, it } from "vitest";
import { paperParts } from "./paperParts";
import { plannedVisits } from "./paperPlanned";
import { h, p, paper, title } from "./papers.fixture";

// A chart export's planned encounters, a cell a line, over made-up papers.

const KNEE = ["Medical; New Patient - 20 Min -", "knee pain or", "swelling", "Northside Example Clinic"];
const CAST = ["Medical; Follow Up - 15 Min -", "cast check", "Northside Example Clinic"];
const planned = (...lines: string[]) =>
  plannedVisits(
    paperParts({
      lines: paper([
        [title("Continuity of Care"), h("Plan of Treatment"), p("Planned Encounters", ...lines)],
      ]),
      barcodes: [],
    }),
  ).map(({ reading, doubt }) => ({ ...reading.values, ...(doubt && { doubt }) }));
const KNEE_VISIT = {
  part: "visit",
  name: "New Patient - knee pain or swelling",
  when: "2031-03-14T09:45",
  who: "Lena Okafor, MD",
  where: "Northside Example Clinic",
};

it("gives each day to the visit that stands at its place, past what else is planned", () => {
  expect(planned(...KNEE, "Start: 14-Mar-2031", "09:45-04:00", "Okafor, MD Lena")).toEqual([KNEE_VISIT]);
  expect(
    planned(
      ...KNEE,
      ...CAST,
      "Planned Observations",
      "Start: 3-Mar-2031 Intent",
      "Comments: To be booked",
      "5/6/31, 10:15 AM Portal Name - Home",
      "Start: 14-Mar-2031",
      "09:45-04:00",
      "Okafor, MD Lena",
      "Appointment Request",
      "Start: 2-Apr-2031",
      "Appointment Request",
      "13:30-04:00",
    ),
  ).toEqual([
    { ...KNEE_VISIT, doubt: "unsure" },
    {
      part: "visit",
      name: "Follow Up - cast check",
      when: "2031-04-02T13:30",
      where: "Northside Example Clinic",
      doubt: "unsure",
    },
  ]);
});

it("names none where there are more visits than days", () => {
  expect(planned(...KNEE, ...CAST, "Start: 14-Mar-2031", "09:45-04:00")).toEqual([
    { part: "visit", when: "2031-03-14T09:45", doubt: "unsure" },
  ]);
});
