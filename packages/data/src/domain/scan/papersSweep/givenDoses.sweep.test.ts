import { papers as doses } from "./doses.fixture";
import { papers as marks } from "./marks.fixture";
import { papers as nursing } from "./nursing.fixture";
import { papers as rates } from "./rates.fixture";
import { papers as sheets } from "./sheets.fixture";
import { papers as later } from "./later.fixture";
import { papers as givenTurned } from "./givenTurned.fixture";
import { tickNoWrongRow } from "./tickNoWrong.fixture";

// What was given in hospital: doses, rates, marks and the sheets that hold them.

tickNoWrongRow({
  doses: [doses(), 30],
  marks: [marks(), 16],
  nursing: [nursing(), 42],
  // One right row waits: its line prints a time that is no dose's.
  rates: [rates(), 24],
  sheets: [sheets(), 34],
  later: [later(), 8],
  // Seven right rows wait: a nurse's signature or a discharge under the doses prints a time of its own.
  givenTurned: [givenTurned(), 71],
});
