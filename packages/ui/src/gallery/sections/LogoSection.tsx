import { LoadingMark, Logo, LogoTile } from "../../index";
import { Example } from "../Example";

/** A made-up app's drawing: a plain ring. */
const Mark = ({ className }: { className: string }) => (
  <LogoTile className={className}>
    <circle cx="32" cy="32" r="14" fill="none" strokeWidth="6" className="stroke-primary-content" />
  </LogoTile>
);

const APP = { mark: Mark, name: "Example", tagline: "A made-up app" };

export function LogoSection() {
  return (
    <>
      <Example label="LogoTile (an app's drawing on the rounded tile)">
        <Mark className="size-16" />
      </Example>
      <Example label="Logo: header">
        <Logo {...APP} />
      </Example>
      <Example label="Logo: footer">
        <Logo {...APP} size="footer" />
      </Example>
      <Example label="Logo: hero">
        <Logo {...APP} size="hero" />
      </Example>
      <Example label="Logo with no tagline">
        <Logo mark={Mark} name="Example" />
      </Example>
      <Example label="LoadingMark with the tile">
        <LoadingMark message="Loading…" mark={<Mark className="size-16" />} />
      </Example>
    </>
  );
}
