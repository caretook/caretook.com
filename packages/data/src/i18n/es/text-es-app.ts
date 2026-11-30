// The Spanish every app screen needs: one lazy chunk, named after this file.
import { errors as english } from "../en/errors";
import errors from "./errors";
import { labels as labelsEnglish } from "../en/labels";
import labels from "./labels";
import { translatedMessage } from "../messageText";
import planText from "./planText";
import passText from "./passText";
import medicationText from "./medicationText";

export default [
  { ...errors, english, translate: translatedMessage },
  { ...labels, english: labelsEnglish },
  planText,
  passText,
  medicationText,
];
