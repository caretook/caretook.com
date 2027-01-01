import { papers as names } from "./names.fixture";
import { papers as places } from "./places.fixture";
import { papers as pageHeads } from "./pageHeads.fixture";
import { papers as visits } from "./visits.fixture";
import { papers as startStop } from "./startStop.fixture";
import { papers as dischargeLists } from "./dischargeLists.fixture";
import { papers as clinicLists } from "./clinicLists.fixture";
import { papers as ordinary1 } from "./ordinary1.fixture";
import { papers as ordinary2 } from "./ordinary2.fixture";
import { papers as ordinary3 } from "./ordinary3.fixture";
import { papers as ordinary4 } from "./ordinary4.fixture";
import { tickNoWrongRow } from "./tickNoWrong.fixture";

// Whole papers as a hospital, a clinic or a pharmacy prints them.

tickNoWrongRow({
  names: [names(), 180],
  // Two right rows wait: a grid's slot "-0600-", and a line that prints a time that is no dose's.
  places: [places(), 25],
  pageHeads: [pageHeads(), 27],
  visits: [visits(), 14],
  startStop: [startStop(), 27],
  dischargeLists: [dischargeLists(), 32],
  clinicLists: [clinicLists(), 49],
  ordinary1: [ordinary1(), 14],
  ordinary2: [ordinary2(), 8],
  ordinary3: [ordinary3(), 32],
  ordinary4: [ordinary4(), 21],
});
