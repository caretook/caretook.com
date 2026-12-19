import type { Language } from "@caretook/data/language";
import type { ReactNode } from "react";

import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "react-email";

// The building blocks every email template uses, on React Email's components
// (table-based markup and inline styles that mail clients understand),
// rendered by @react-email/render. Every template wraps its body in
// EmailLayout, in the recipient's language. No health details in any of
// them (see define.ts).

/** The product's name, the same in every language. */
const PRODUCT_NAME = "Caretook";

/** The button's fill and a text link's ink. */
const ACCENT = "#432dd7";

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const EmailLayout = ({
  language,
  preview,
  app,
  children,
}: {
  language: Language;
  preview: string;
  /** A registered app's name (and logo address): they stand where Caretook's name does. */
  app?: { name: string; logoUrl?: string };
  children: ReactNode;
}) => (
  <Html lang={language}>
    <Head>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
    </Head>
    {/* The inbox preview line; hidden in the message and left out of the plain text. */}
    <Preview>{preview}</Preview>
    <Body
      style={{
        margin: 0,
        padding: "24px 12px",
        backgroundColor: "#f6f6f4",
        fontFamily: FONT,
        color: "#1f2328",
      }}
    >
      <Container style={{ maxWidth: 520, backgroundColor: "#ffffff", borderRadius: 8, padding: 28 }}>
        {app?.logoUrl ? (
          <Img src={app.logoUrl} alt={app.name} height={40} style={{ height: 40, margin: "0 0 12px" }} />
        ) : null}
        <Text style={{ margin: "0 0 20px", fontSize: 18, lineHeight: "24px", fontWeight: 600 }}>
          {app?.name ?? PRODUCT_NAME}
        </Text>
        {children}
      </Container>
    </Body>
  </Html>
);

export const Paragraph = ({ children }: { children: ReactNode }) => (
  <Text style={{ margin: "0 0 16px", fontSize: 16, lineHeight: "24px" }}>{children}</Text>
);

export const ButtonLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Section style={{ margin: "24px 0" }}>
    <Button
      href={href}
      style={{
        backgroundColor: ACCENT,
        color: "#ffffff",
        padding: "12px 20px",
        borderRadius: 6,
        fontSize: 16,
        fontWeight: 600,
        textDecoration: "none",
      }}
    >
      {children}
    </Button>
  </Section>
);

/** A paragraph holding one link, for a page to read rather than a thing to do (which is a `ButtonLink`). */
export const TextLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Paragraph>
    <Link href={href} style={{ color: ACCENT, textDecoration: "underline" }}>
      {children}
    </Link>
  </Paragraph>
);

/** The app's warning `Notice` (light theme), as fixed colors: 7:1 text on its tint. */
const WARNING = { box: "#fffaef", ink: "#704f00", sign: "\u26a0\ufe0e" };

/**
 * A warning in a pale yellow block, beside a sign. The padding is on the cells (Outlook drops a table's),
 * and the sign is a character (no image to block), left out of the plain text and hidden from screen readers.
 */
export const Warning = ({ children }: { children: ReactNode }) => (
  <Row
    style={{
      margin: "0 0 16px",
      backgroundColor: WARNING.box,
      borderRadius: 8,
    }}
  >
    <Column width={24} style={{ width: 24, padding: "12px 0 12px 14px", verticalAlign: "top" }}>
      <Text
        aria-hidden="true"
        data-skip-in-text="true"
        style={{ margin: 0, fontSize: 16, lineHeight: "24px", color: WARNING.ink }}
      >
        {WARNING.sign}
      </Text>
    </Column>
    <Column style={{ padding: "12px 14px 12px 8px", verticalAlign: "top" }}>
      <Text style={{ margin: 0, fontSize: 16, lineHeight: "24px", color: WARNING.ink }}>{children}</Text>
    </Column>
  </Row>
);

/** A one-time code in large, spaced type (sign-in codes). */
export const Code = ({ children }: { children: ReactNode }) => (
  <Text
    style={{
      margin: "24px 0",
      fontSize: 32,
      lineHeight: "40px",
      fontWeight: 700,
      letterSpacing: 6,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    }}
  >
    {children}
  </Text>
);

export const Muted = ({ children }: { children: ReactNode }) => (
  <Text style={{ margin: "24px 0 0", fontSize: 13, lineHeight: "20px", color: "#656d76" }}>{children}</Text>
);
