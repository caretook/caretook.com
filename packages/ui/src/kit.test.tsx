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

describe("the kit's setup", () => {
  it("says the English words and the error as given with no provider", () => {
    expect(renderToStaticMarkup(<Said error="Name is required" />)).toBe(
      "<p>Close|Cancel|Name is required</p>",
    );
  });

  it("says the app's words and errors, English where it gave none", () => {
    const html = renderToStaticMarkup(
      <KitProvider words={{ close: "Fermer" }} errorText={(m) => `[${m}]`}>
        <Said error="Name is required" />
      </KitProvider>,
    );
    expect(html).toBe("<p>Fermer|Cancel|[Name is required]</p>");
  });

  it("leaves an error that isn't a string as it is", () => {
    const html = renderToStaticMarkup(
      <KitProvider errorText={(m) => `[${m}]`}>
        <Said error={42} />
      </KitProvider>,
    );
    expect(html).toBe("<p>Close|Cancel|42</p>");
  });
});
