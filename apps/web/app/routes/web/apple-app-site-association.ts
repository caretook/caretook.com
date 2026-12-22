import { appleTeamId, appSiteAssociation, wellKnownJson } from "./wellKnown";

// /.well-known/apple-app-site-association (web only; ./wellKnown.ts).
export const loader = () => {
  const teamId = appleTeamId();
  return wellKnownJson(teamId && appSiteAssociation(teamId));
};
