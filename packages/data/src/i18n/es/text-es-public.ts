// The Spanish every page needs, the signed-out ones too: one lazy chunk, named after this file.
import { errors as english } from "../en/errors";
import auth from "./auth";
import common from "./common";
import errors from "./errors";
import joining from "./joining";
import consents from "./consents";
import marketing from "./marketing";
import publicForms from "./publicForms";
import connectPage from "./connectPage";
import { translatedMessage } from "../messageText";

export default [
  common,
  auth,
  { ...errors, english, translate: translatedMessage },
  joining,
  consents,
  marketing,
  publicForms,
  connectPage,
];
