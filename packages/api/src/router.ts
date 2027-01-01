import { account } from "./app-shell/account";
import { app } from "./apps/apps";
import { admin } from "./admin/admin";
import { announcement } from "./admin/announcement";
import { booklet } from "./booklet/booklet";
import { calendars } from "./calendars/calendars";
import { accessCode } from "./care-groups/groups";
import { careGroup } from "./care-groups/careGroup";
import { demo } from "./demo/demo";
import { connector } from "./connectors/connector";
import { documents } from "./documents/documents";
import { invite } from "./care-groups/invites";
import { joinRequest } from "./care-groups/joinRequests";
import { me } from "./app-shell/me";
import { problemReports } from "./app-shell/problemReports";
import { pushDevices } from "./app-shell/pushDevices";
import { publicForms } from "./marketing/publicForms";
import { search } from "./search/search";
import { sync } from "./sync";
import { timeline } from "./timeline/timeline";
import { usage } from "./usage/usage";

export const router = {
  me,
  account,
  app,
  careGroup,
  timeline,
  sync,
  invite,
  joinRequest,
  accessCode,
  demo,
  admin,
  public: { ...publicForms, announcement },
  search,
  connector,
  calendars,
  booklet,
  documents,
  problemReports,
  push: { device: pushDevices },
  usage,
};
export type Router = typeof router;
