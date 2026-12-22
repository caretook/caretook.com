import { describe, it } from "vitest";
import { Button } from "./Button";

// Type-only: `tsc` checks this file; nothing here runs a render.
describe("Button types", () => {
  it("a link-variant Button refuses size, shape, block and pressed", () => {
    void (() => {
      // @ts-expect-error -- the link look has no size.
      Button({ variant: "link", size: "lg", children: "x" });
      // @ts-expect-error -- the link look has no shape.
      Button({ variant: "link", shape: "pill", children: "x" });
      // @ts-expect-error -- the link look has no block.
      Button({ variant: "link", block: true, children: "x" });
      // @ts-expect-error -- the link look is not a toggle.
      Button({ variant: "link", pressed: true, children: "x" });
    });
  });

  it("a link-variant Button still takes onClick, to and href", () => {
    void (() => {
      Button({ variant: "link", onClick: () => {}, children: "x" });
      Button({ variant: "link", to: "/somewhere", children: "x" });
      Button({ variant: "link", href: "https://example.com", children: "x" });
    });
  });

  it("a button-look Button takes size, shape, block and pressed", () => {
    void (() => {
      Button({ variant: "primary", size: "sm", shape: "pill", block: true, pressed: true, children: "x" });
    });
  });
});
