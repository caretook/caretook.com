import { papers as home } from "./home.fixture";
import { papers as notes } from "./notes.fixture";
import { papers as columns } from "./columns.fixture";
import { papers as wholeList } from "./wholeList.fixture";
import { papers as asides } from "./asides.fixture";
import { papers as cells } from "./cells.fixture";
import { papers as people } from "./people.fixture";
import { papers as twoLists } from "./twoLists.fixture";
import { tickNoWrongRow } from "./tickNoWrong.fixture";

// Lists of medicines for home: their headings, columns, notes and people.

tickNoWrongRow({
  home: [home(), 23],
  notes: [notes(), 124],
  columns: [columns(), 7],
  wholeList: [wholeList(), 36],
  asides: [asides(), 21],
  cells: [cells(), 57],
  people: [people(), 35],
  twoLists: [twoLists(), 4],
});
