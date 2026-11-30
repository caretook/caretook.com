// The Spanish every page needs, the signed-out ones too: one lazy chunk, named after this file.
import { errors as english } from "../en/errors";
import auth from "./auth";
import common from "./common";
import errors from "./errors";
import { translatedMessage } from "../messageText";

export default [common, auth, { ...errors, english, translate: translatedMessage }];
