import { androidFingerprints, assetLinks, wellKnownJson } from "./wellKnown";

// /.well-known/assetlinks.json (web only; ./wellKnown.ts).
export const loader = () => {
  const fingerprints = androidFingerprints();
  return wellKnownJson(fingerprints && assetLinks(fingerprints));
};
