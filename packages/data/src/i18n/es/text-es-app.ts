// The Spanish every app screen needs: one lazy chunk, named after this file.
import { errors as english } from "../en/errors";
import errors from "./errors";
import { labels as labelsEnglish } from "../en/labels";
import labels from "./labels";
import medicationText from "./medicationText";

export default [{ ...errors, english }, { ...labels, english: labelsEnglish }, medicationText];
