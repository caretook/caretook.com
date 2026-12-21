import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KitProvider, useErrorText } from "./kit";
import { useKitText } from "./kitWords";

function Said({ error }: { error: unknown }) {
  const words = useKitText();
  const said = useErrorText();
  return (
    <p>
      {words.close}|{words.cancel}|{String(said(error))}
    </p>
  );
}

// Settings hooks, as an app defines them: once, outside any component.
const errorsInBrackets = (m: string) => `[${m}]`;
const useFrench = () => ({ words: { close: "Fermer" }, errorText: errorsInBrackets });
const useBrackets = () => ({ errorText: errorsInBrackets });

describe("the kit's setup", () => {
  it("says the English words and the error as given with no provider", () => {
    expect(renderToStaticMarkup(<Said error="Name is required" />)).toBe(
      "<p>Close|Cancel|Name is required</p>",
    );
  });

  it("says the app's words and errors, English where it gave none", () => {
    const html = renderToStaticMarkup(
      <KitProvider useSettings={useFrench}>
        <Said error="Name is required" />
      </KitProvider>,
    );
    expect(html).toBe("<p>Fermer|Cancel|[Name is required]</p>");
  });

  it("leaves an error that isn't a string as it is", () => {
    const html = renderToStaticMarkup(
      <KitProvider useSettings={useBrackets}>
        <Said error={42} />
      </KitProvider>,
    );
    expect(html).toBe("<p>Close|Cancel|42</p>");
  });

  it("calls the app's hook in each component, where it renders", () => {
    const seen: string[] = [];
    const useSeen = () => {
      seen.push("called");
      return {};
    };
    renderToStaticMarkup(
      <KitProvider useSettings={useSeen}>
        <Said error="a" />
        <Said error="b" />
      </KitProvider>,
    );
    expect(seen).toHaveLength(4);
  });
});
