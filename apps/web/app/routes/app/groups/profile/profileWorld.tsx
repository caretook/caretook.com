import type { GroupFileAudiences } from "@caretook/data/domain";
import type { Device, DeviceOptions, DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";
import type { EmergencyListInput, EmergencyRef } from "@caretook/data/schema";
import type { ProfileSheet } from "~/lib/profiles/urls";

import { isWriterRole } from "@caretook/data/permissions";
import * as timeline from "~/routes/app/groups/timeline/route";
import * as oldAllergies from "./allergies/route";
import * as editAllergy from "./allergies/edit/route";
import * as newAllergy from "./allergies/new/route";
import * as basics from "./basics/route";
import * as editCondition from "./conditions/edit/route";
import * as newCondition from "./conditions/new/route";
import * as viewCondition from "./conditions/view/route";
import * as contact from "./contact/route";
import * as newDocument from "./documents/new/route";
import * as viewDocument from "./documents/view/route";
import * as emergency from "./emergency/route";
import * as editPlan from "./insurance/edit/route";
import * as newPlan from "./insurance/new/route";
import * as location from "./location/route";
import * as print from "./print/route";
import * as note from "./note/route";
import * as profile from "./route";
import * as routine from "./routine/route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import {
  documentHandlers,
  documentRows,
  newDocumentStore,
  sealDocument,
  type DocumentStore,
  type SeededDocument,
} from "./documentsWorld";
import {
  contactShare,
  fx,
  recipientDetails,
  recipientHome,
  recipientHomeAddress,
  TEST_GROUP,
  TEST_RECIPIENT,
  TEST_USER,
} from "../../../../../test/fixtures";

// The profile's component tests share one fictional recipient, like the
// seeds' Grandma Edie (profiles.mjs used her): Grandma June's basics and note,
// her writers-only details (a home phone, email, two plans), and an
// emergency list across members with a phone and a saved person.
// The server is a small in-memory stand-in: each save updates it and syncs
// the changed rows back, as the real sync would, so a sheet closes the way it
// does on a phone. Only `*.browser.test.tsx` files import it.

const GROUP = TEST_GROUP.id;
export const PROFILE_URL = `/app/groups/${GROUP}/profile`;
export const sheetUrl = (sheet: ProfileSheet) => `${PROFILE_URL}/${sheet}`;
export const PRINT_URL = `${PROFILE_URL}/print`;
export const TIMELINE_URL = `/app/groups/${GROUP}/timeline`;

const P = "/app/groups/:groupId/profile";
/** The profile with its sheets, the emergency sheet's page and the timeline (as routes.ts nests them). */
export const PROFILE_ROUTES: DeviceRoute[] = [
  {
    path: P,
    module: profile,
    children: [
      { path: `${P}/basics`, module: basics },
      { path: `${P}/location`, module: location },
      { path: `${P}/note`, module: note },
      { path: `${P}/routine`, module: routine },
      { path: `${P}/contact`, module: contact },
      { path: `${P}/insurance/new`, module: newPlan },
      { path: `${P}/insurance/:planId`, module: editPlan },
      { path: `${P}/emergency`, module: emergency },
      { path: `${P}/allergies`, module: oldAllergies },
      { path: `${P}/allergies/new`, module: newAllergy },
      { path: `${P}/allergies/:allergyId`, module: editAllergy },
      { path: `${P}/conditions/new`, module: newCondition },
      { path: `${P}/conditions/:conditionId`, module: viewCondition },
      { path: `${P}/conditions/:conditionId/edit`, module: editCondition },
      { path: `${P}/documents/new`, module: newDocument },
      { path: `${P}/documents/:documentId`, module: viewDocument },
    ],
  },
  { path: `${P}/print`, module: print },
  { path: "/app/groups/:groupId/timeline", module: timeline },
];

export const SAM = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a02", name: "Sam Okafor" };
export const RITA = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a03", name: "Rita Okafor" };
const MEMBERSHIP = {
  me: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d01",
  sam: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d02",
  rita: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d03",
};
export const NORA_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1e01";

export const HOME_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01";
export const ADDRESS_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02";

/** Grandma June's profile row's fields. */
export const JUNE = {
  name: TEST_RECIPIENT.name,
  preferredName: TEST_RECIPIENT.preferredName,
  dateOfBirth: "1940-06-02",
  codeStatus: "dnr",
  bloodType: "A+",
  primaryLanguage: "English",
  pronouns: "she/her",
  notes: "Hard of hearing on the right: sit on her left. Uses a cane outdoors.",
};

/** Her age today in her zone (America/Los_Angeles, the test browser's too), as the page says it. */
export const juneAge = () => {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return `Age ${y - 1940 - (m < 6 || (m === 6 && d < 2) ? 1 : 0)}`;
};

export const DETAILS = {
  phones: [{ label: "Home", number: "(555) 010-7100" }],
  email: "june.moreno@example.com",
  insurance: [
    {
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1f01",
      rank: "primary",
      insurer: "Medicare",
      planName: "Part A and B",
      memberId: "1EG4-TE5-MK99",
      groupNumber: null,
      phone: "(555) 010-7300",
    },
    {
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1f02",
      rank: "secondary",
      insurer: "Example Mutual Health",
      planName: "Medigap Plan G",
      memberId: "EMH-100200-01",
      groupNumber: "GRP-77001",
      phone: "(555) 010-7310",
    },
  ] as Record<string, unknown>[],
};

/** A saved person as the server holds them (`userId`: the account they name). */
type ContactState = {
  id: string;
  name: string;
  type: "person" | "neighbor";
  specialty: string | null;
  phone: string | null;
  rank: number | null;
  userId: string | null;
};
export const NORA: ContactState = {
  id: NORA_ID,
  name: "Nora Example",
  type: "neighbor",
  specialty: "Across the street",
  phone: "(555) 010-7044",
  rank: 3,
  userId: null,
};
/** A saved person who isn't on the list and has no phone. */
export const THEO: ContactState = {
  ...NORA,
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1e02",
  name: "Theo Example",
  specialty: null,
  phone: null,
  rank: null,
};

type MemberState = {
  membershipId: string;
  userId: string;
  name: string;
  role: GroupRole;
  relationship: string | null;
  phone: string | null;
  rank: number | null;
  primary: boolean;
  droppedAt: string | null;
};

/** What the stand-in server holds: it starts as the world and follows every save. */
export type ProfileServer = {
  recipient: typeof JUNE & Record<string, unknown>;
  /** The home row's City, State; null until a save makes one. */
  home: { id: string; city: string | null; state: string | null } | null;
  /** The home's street and ZIP, on their own row, which every member gets; null until a save makes one. */
  address: { id: string; street: string | null; zip: string | null } | null;
  details: typeof DETAILS & Record<string, unknown>;
  members: MemberState[];
  contacts: ContactState[];
  /** The documents and their sealed files. */
  documents: DocumentStore;
};

const startingServer = (role: GroupRole): ProfileServer => ({
  recipient: { ...JUNE },
  home: null,
  address: null,
  details: structuredClone(DETAILS),
  documents: newDocumentStore(),
  contacts: [{ ...NORA }, { ...THEO }],
  members: [
    {
      membershipId: MEMBERSHIP.me,
      userId: TEST_USER.id,
      name: TEST_USER.name,
      role,
      relationship: "Grandson",
      phone: "(555) 010-7001",
      rank: 1,
      primary: true,
      droppedAt: null,
    },
    {
      membershipId: MEMBERSHIP.sam,
      userId: SAM.id,
      name: SAM.name,
      role: "caretaker",
      relationship: "Aide from Brightside Care",
      phone: "(555) 010-7002",
      rank: 2,
      primary: false,
      droppedAt: null,
    },
    {
      membershipId: MEMBERSHIP.rita,
      userId: RITA.id,
      name: RITA.name,
      role: "viewer",
      relationship: null,
      phone: null,
      rank: null,
      primary: false,
      droppedAt: null,
    },
  ],
});

/** The device's rows for what the server holds (a viewer's device has no details row). */
export const rowsFor = (server: ProfileServer, role: GroupRole): Fixtures => [
  fx.group(server.documents.audiences),
  fx.recipient(server.recipient),
  server.home && recipientHome(server.home),
  server.members.map((m) => [
    m.userId !== TEST_USER.id && fx.user({ id: m.userId, name: m.name }),
    fx.member({
      id: m.membershipId,
      userId: m.userId,
      role: m.role,
      relationship: m.relationship,
      contactPhones: m.phone === null ? null : JSON.stringify([{ label: "Mobile", number: m.phone }]),
      emergencyRank: m.rank,
      isPrimaryContact: m.primary ? 1 : 0,
      emergencyDroppedAt: m.droppedAt,
    }),
    m.phone !== null &&
      contactShare({
        memberId: m.membershipId,
        userId: m.userId,
        phones: [{ label: "Mobile", number: m.phone }],
      }),
  ]),
  server.contacts.map((c) =>
    fx.provider({
      id: c.id,
      name: c.name,
      type: c.type,
      specialty: c.specialty,
      phones: c.phone === null ? [] : [{ label: "", number: c.phone }],
      emergencyRank: c.rank,
      memberUserId: c.userId,
    }),
  ),
  isWriterRole(role) && recipientDetails(server.details),
  server.address && recipientHomeAddress({ homeId: HOME_ID, ...server.address }),
  documentRows(server.documents, role),
];

type Input = Record<string, unknown> & { groupId: string };

export type ProfileDevice = Device & {
  server: ProfileServer;
  /** Every call the screen made, by procedure. */
  calls: ReturnType<typeof apiCalls>;
  /** Seal a document into the server and sync it down. */
  seedDocument: (seed?: SeededDocument) => Promise<string>;
};

/**
 * Open a screen in Grandma June's world as `role`, connected (online) by
 * default. Saves go to the stand-in server and sync back.
 */
export const openProfile = async ({
  role = "owner",
  url = PROFILE_URL,
  connected = true,
  routes = [],
  documents = [],
  audiences,
  ...options
}: Omit<DeviceOptions, "route" | "role" | "bareDevice"> & {
  role?: GroupRole;
  /** Documents the server already holds, sealed with the real envelope. */
  documents?: SeededDocument[];
  /** The group's starting audiences for new files (unset, the server's defaults). */
  audiences?: Partial<GroupFileAudiences>;
  /** More routes beside the profile's (the Members page). */
  routes?: DeviceRoute[];
} = {}) => {
  const server = startingServer(role);
  if (audiences) server.documents.audiences = { ...server.documents.audiences, ...audiences };
  for (const seed of documents) server.documents.documents.push(await sealDocument(server.documents, seed));
  const calls = apiCalls();
  let device: Device | null = null;
  const push = () => device!.sync(rowsFor(server, role));

  const api = calls.record({
    "careGroup.updateRecipient": async (input) => {
      const { groupId: _, ...fields } = input as Input;
      server.recipient = { ...server.recipient, ...fields };
      await push();
      return null;
    },
    "careGroup.saveRecipientHome": async (input) => {
      const {
        groupId: _,
        timeZone,
        street,
        zip,
        ...place
      } = input as Input & {
        street?: string | null;
        zip?: string | null;
      };
      const addressed = street !== undefined || zip !== undefined;
      if (timeZone) server.recipient = { ...server.recipient, timeZone };
      if (addressed || Object.keys(place).length)
        server.home = { ...(server.home ?? { id: HOME_ID, city: null, state: null }), ...place };
      if (addressed) {
        const saved = server.address ?? { id: ADDRESS_ID, street: null, zip: null };
        server.address = {
          ...saved,
          ...(street !== undefined && { street }),
          ...(zip !== undefined && { zip }),
        };
      }
      await push();
      return null;
    },
    "careGroup.updateRecipientDetails": async (input) => {
      const { groupId: _, ...fields } = input as Input;
      server.details = { ...server.details, ...fields };
      await push();
      return null;
    },
    "careGroup.saveEmergencyList": async (input) => {
      const { people, primaryUserId } = input as Input & EmergencyListInput;
      const refs = people.map((person): EmergencyRef => {
        if (person.kind === "member") return person;
        if (person.kind === "contact") {
          const contact = server.contacts.find((c) => c.id === person.contactId)!;
          contact.phone ??= person.phone ?? null;
          return { kind: "contact", contactId: person.contactId };
        }
        const { id, name, phone, relationship } = person;
        const saved = { type: "person" as const, specialty: relationship ?? null, rank: null, userId: null };
        server.contacts.push({ id, name, phone, ...saved });
        return { kind: "contact", contactId: id };
      });
      const rank = (key: string) =>
        refs.findIndex((ref) => (ref.kind === "member" ? ref.userId : ref.contactId) === key) + 1 || null;
      for (const m of server.members) {
        m.rank = rank(m.userId);
        m.droppedAt = null;
        if (primaryUserId !== undefined) m.primary = m.userId === primaryUserId;
      }
      for (const c of server.contacts) c.rank = rank(c.id);
      await push();
      return { contacts: refs, primaryUserId: server.members.find((m) => m.primary)?.userId ?? null };
    },
    "careGroup.updateMemberDetails": async (input) => {
      const { userId, phones } = input as Input & { userId: string; phones: { number: string }[] };
      const member = server.members.find((m) => m.userId === userId)!;
      member.phone = phones[0]?.number ?? null;
      await push();
      const seen = { phones, email: null, address: null };
      return { userId, relationship: member.relationship, ...seen, share: seen };
    },
    ...documentHandlers(server.documents, role, push),
    ...options.api,
  });

  device = await renderWithDevice({
    route: [...PROFILE_ROUTES, ...routes],
    url,
    role,
    bareDevice: true,
    connected,
    ...options,
    api,
    fixtures: [rowsFor(server, role), options.fixtures],
  });
  const seedDocument = async (seed?: SeededDocument) => {
    const stored = await sealDocument(server.documents, seed);
    server.documents.documents.push(stored);
    await push();
    return stored.id;
  };
  return { ...device, server, calls, seedDocument } satisfies ProfileDevice;
};

// --- DOM helpers (profiles.mjs's selectors) ----------------------------------

/** The page's sections, in order. */
export const sections = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-section]")].map((s) => s.dataset.section);

/** The Basics card's lines, by field. */
export const basicsLines = (): Record<string, string | undefined> =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>("main [data-basic]")].map(
      (el): [string, string | undefined] => [
        el.dataset.basic ?? "",
        el.querySelector("dd")?.textContent?.trim(),
      ],
    ),
  );

/** A control's error: the text of its `-error` description. */
export const errorOf = (el: Element | null) => {
  const id = (el?.getAttribute("aria-describedby") ?? "").split(" ").find((d) => d.endsWith("-error"));
  return id ? (document.getElementById(id)?.textContent?.trim() ?? "") : "";
};

/** The emergency card's names in order, the primary contact marked "*". */
export const emergencyNames = () =>
  [...document.querySelectorAll("main [data-section=emergency] li[data-emergency-entry]")].map(
    (li) =>
      (li.querySelector("[data-emergency-name]")?.textContent?.trim() ?? "") +
      (li.hasAttribute("data-primary") ? "*" : ""),
  );
