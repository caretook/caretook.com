import { BackLink } from "../../index";
import { Example } from "../Example";

export function BackLinkSection() {
  return (
    <Example label="Above a page's heading">
      <BackLink to="/dev/ui" label="Providers" />
    </Example>
  );
}
