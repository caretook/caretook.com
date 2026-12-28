import { papers as banners } from "./banners.fixture";
import { papers as moreColumns } from "./moreColumns.fixture";
import { papers as twice } from "./twice.fixture";
import { tickNoWrongRow } from "./tickNoWrong.fixture";

// One plain sheet with a banner, a column or a second list that turns it.

tickNoWrongRow({
  banners: [banners(), 46],
  moreColumns: [moreColumns(), 109],
  twice: [twice(), 41],
});
