/**
 * Where a focused text box with a box around it (`.input`) shows its ring: the
 * box's outline and the input's own, and what they are when it shows just one,
 * the box's, in the primary colour.
 */
export function boxedFocus(input: HTMLElement) {
  const box = input.parentElement ?? input;
  const probe = document.createElement("span");
  probe.style.color = "var(--color-primary)";
  document.body.append(probe);
  try {
    const { outlineStyle, outlineColor } = getComputedStyle(box);
    return {
      rings: { box: `${outlineStyle} ${outlineColor}`, input: getComputedStyle(input).outlineStyle },
      oneRing: { box: `solid ${getComputedStyle(probe).color}`, input: "none" },
    };
  } finally {
    probe.remove();
  }
}
