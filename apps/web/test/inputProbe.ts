/** The text size of the kit's ordinary text box, read off one put on the page. */
export function plainInputFontSize() {
  const field = document.createElement("label");
  field.className = "input";
  const input = document.createElement("input");
  field.append(input);
  document.body.append(field);
  try {
    return getComputedStyle(input).fontSize;
  } finally {
    field.remove();
  }
}
