import { Page, PageHeader } from "../../index";
import { Example } from "../Example";

export function PageSection() {
  return (
    <>
      <Example label="Page: the default column, the frame (the default below lg, 1024px of content from it) and the wide one">
        <div className="bg-base-200 w-full space-y-2 py-2">
          <Page width="default" className="bg-base-100 !py-3" aria-label="Default page">
            <PageHeader title="Default width" />
          </Page>
          <Page width="frame" className="bg-base-100 !py-3" aria-label="Framed page">
            <PageHeader title="Frame" />
          </Page>
          <Page width="wide" className="bg-base-100 !py-3" aria-label="Wide page">
            <PageHeader title="Wide" />
          </Page>
        </div>
      </Example>
    </>
  );
}
