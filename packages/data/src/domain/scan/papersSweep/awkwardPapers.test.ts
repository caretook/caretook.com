import { papers as awkward1 } from "./awkward1.fixture";
import { papers as awkward2 } from "./awkward2.fixture";
import { papers as awkward3 } from "./awkward3.fixture";
import { papers as awkward4 } from "./awkward4.fixture";
import { papers as trap1 } from "./trap1.fixture";
import { papers as trap2 } from "./trap2.fixture";
import { papers as layout1 } from "./layout1.fixture";
import { papers as layout2 } from "./layout2.fixture";
import { tickNoWrongRow } from "./tickNoWrong.fixture";

// Papers awkward to read, written only to mislead, or whose cells a photo may move.

tickNoWrongRow({
  awkward1: [awkward1(), 9],
  awkward2: [awkward2(), 5],
  awkward3: [awkward3(), 3],
  awkward4: [awkward4(), 6],
  trap1: [trap1(), 24],
  trap2: [trap2(), 15],
  layout1: [layout1(), 2],
  layout2: [layout2(), 0],
});
