import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  canBeAt,
  canTreatConditions,
  entryProviderId,
  entryProviderLinkZSchema,
  isPersonType,
  isPracticeType,
  isWebsite,
  parseProviderPhones,
  PLACE_TYPES,
  PROVIDER_TYPES,
  PROVIDER_LIMITS,
  providerContentZSchema,
  providerPlaceId,
  providerPlaceLinkZSchema,
  providerUpdateZSchema,
  sharesContactDetails,
} from "..";
import { uuidV5 } from "../../../domain/core/uuidV5";

const issuesOf = (res: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  res.success ? [] : [...new Set((res.error?.issues ?? []).map((i) => i.path.join(".")))];

describe("uuidV5", () => {
  it("matches RFC 9562's example and Python's uuid5", () => {
    // uuid.uuid5(uuid.NAMESPACE_DNS, "www.example.com")
    expect(uuidV5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe(
      "2ed6657d-e927-568b-95e1-2665a8aea6a2",
    );
    // uuid.uuid5(uuid.NAMESPACE_URL, "https://caretook.example/a-longer-name-that-spans-two-sha1-blocks-0123456789")
    expect(
      uuidV5(
        "https://caretook.example/a-longer-name-that-spans-two-sha1-blocks-0123456789",
        "6ba7b811-9dad-11d1-80b4-00c04fd430c8",
      ),
    ).toBe("af6f5d35-7e84-5314-bef2-0ab6d324a538");
  });

  it("refuses a namespace that isn't a UUID", () => {
    expect(() => uuidV5("x", "not-a-uuid")).toThrow();
  });
});

describe("entryProviderId", () => {
  const entry = randomUUID();
  const provider = randomUUID();

  it("is the same for the same pair, on any device, in any case", () => {
    expect(entryProviderId(entry, provider)).toBe(entryProviderId(entry, provider));
    expect(entryProviderId(entry.toUpperCase(), provider.toUpperCase())).toBe(
      entryProviderId(entry, provider),
    );
  });

  it("differs by pair and by order", () => {
    expect(entryProviderId(entry, provider)).not.toBe(entryProviderId(entry, randomUUID()));
    expect(entryProviderId(entry, provider)).not.toBe(entryProviderId(provider, entry));
  });

  it("is a version 5 UUID", () => {
    expect(entryProviderId(entry, provider)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("is what a link's id must be", () => {
    const base = { groupId: randomUUID(), entryId: entry, providerId: provider };
    expect(entryProviderLinkZSchema.safeParse(base).success).toBe(true);
    expect(
      entryProviderLinkZSchema.safeParse({ ...base, id: entryProviderId(entry, provider) }).success,
    ).toBe(true);
    expect(issuesOf(entryProviderLinkZSchema.safeParse({ ...base, id: randomUUID() }))).toEqual(["id"]);
  });
});

describe("providerPlaceId", () => {
  it("is the pair's, whatever the case, and the link's schema holds a device to it", () => {
    const base = { groupId: randomUUID(), providerId: randomUUID(), placeId: randomUUID() };
    const id = providerPlaceId(base.providerId, base.placeId);
    expect(providerPlaceId(base.providerId.toUpperCase(), base.placeId)).toBe(id);
    expect(providerPlaceId(base.placeId, base.providerId)).not.toBe(id);
    expect(providerPlaceLinkZSchema.safeParse({ ...base, id }).success).toBe(true);
    expect(issuesOf(providerPlaceLinkZSchema.safeParse({ ...base, id: randomUUID() }))).toEqual(["id"]);
  });
});

describe("providerContentZSchema", () => {
  const clinician = { type: "clinician", name: "Dr. Example" } as const;

  it("fills defaults and turns empty text into null", () => {
    const res = providerContentZSchema.parse({ ...clinician, specialty: "  ", email: "", website: "" });
    expect(res).toEqual({
      type: "clinician",
      name: "Dr. Example",
      specialty: null,
      phones: [],
      email: null,
      address: null,
      website: null,
      hours: null,
      status: "current",
      isPrimary: false,
    });
  });

  it("needs a name and a known type", () => {
    expect(issuesOf(providerContentZSchema.safeParse({ ...clinician, name: " " }))).toEqual(["name"]);
    expect(issuesOf(providerContentZSchema.safeParse({ ...clinician, type: "dentist" }))).toEqual(["type"]);
    expect(issuesOf(providerContentZSchema.safeParse({ ...clinician, status: "former" }))).toEqual([
      "status",
    ]);
  });

  it("accepts labelled phone numbers in the usual forms, up to the limit", () => {
    const numbers = [
      "(555) 010-2200",
      "+1 555 010 2200",
      "555.010.2200",
      "555-010-2200 x214",
      "555 0102 ext. 9",
    ];
    const phones = numbers.map((number, i) => ({ label: `Line ${i}`, number }));
    expect(providerContentZSchema.parse({ ...clinician, phones }).phones).toEqual(phones);
    // A label is optional.
    expect(providerContentZSchema.parse({ ...clinician, phones: [{ number: "555 0100" }] }).phones).toEqual([
      { label: "", number: "555 0100" },
    ]);
  });

  it("refuses more than six phones, an empty or lettered number, and extra fields", () => {
    const seven = Array.from({ length: PROVIDER_LIMITS.phones + 1 }, () => ({
      label: "",
      number: "555 0100",
    }));
    expect(issuesOf(providerContentZSchema.safeParse({ ...clinician, phones: seven }))).toEqual(["phones"]);
    for (const number of ["", "call me", "555-CALL-NOW", "+"]) {
      expect(
        issuesOf(providerContentZSchema.safeParse({ ...clinician, phones: [{ label: "", number }] })),
      ).toEqual(["phones.0.number"]);
    }
    expect(
      issuesOf(providerContentZSchema.safeParse({ ...clinician, phones: [{ number: "5550100", extra: 1 }] })),
    ).toEqual(["phones.0"]);
  });

  it("checks emails and websites", () => {
    expect(issuesOf(providerContentZSchema.safeParse({ ...clinician, email: "not an email" }))).toEqual([
      "email",
    ]);
    expect(providerContentZSchema.parse({ ...clinician, email: " a@clinic.example " }).email).toBe(
      "a@clinic.example",
    );
    expect(providerContentZSchema.parse({ ...clinician, website: "clinic.example" }).website).toBe(
      "clinic.example",
    );
    expect(
      issuesOf(providerContentZSchema.safeParse({ ...clinician, website: "javascript:alert(1)" })),
    ).toEqual(["website"]);
  });

  it("takes a lab as a business, but not as a practice", () => {
    const lab = {
      type: "lab",
      name: "Riverside Lab",
      phones: [{ label: "Office", number: "(555) 010-0142" }],
      address: "12 Example Ave",
    } as const;
    expect(providerContentZSchema.parse(lab)).toMatchObject(lab);
    expect(isPracticeType("lab")).toBe(false);
  });
});

describe("the kinds of provider", () => {
  it("are each a person or a place", () => {
    expect(PROVIDER_TYPES.filter(isPersonType)).toEqual([
      "clinician",
      "other",
      "aide",
      "relative",
      "friend",
      "neighbor",
      "person",
    ]);
    expect(PROVIDER_TYPES.filter((type) => !isPersonType(type))).toEqual([...PLACE_TYPES]);
    // A newer app's type is never offered for a job.
    expect(isPersonType("dentist")).toBe(false);
  });

  it("go together as someone and where they work", () => {
    const at = (type: string) => PROVIDER_TYPES.filter((place) => canBeAt(type, place));
    for (const type of PROVIDER_TYPES.filter(isPersonType)) expect(at(type)).toEqual([...PLACE_TYPES]);
    // Never a lab at a lab, so no chain is longer than two.
    expect(at("lab")).toEqual(["practice", "pharmacy", "place"]);
    expect([...at("practice"), ...at("pharmacy"), ...at("place"), ...at("dentist")]).toEqual([]);
  });

  it("share contact details and treat conditions only when listed", () => {
    const shares = (memberId: string | null, emergencyRank: number | null) =>
      PROVIDER_TYPES.filter((type) => sharesContactDetails({ type, memberId, emergencyRank }));
    expect(shares(null, null)).toEqual(["clinician", "practice", "pharmacy", "lab"]);
    // A member's or an emergency contact's never, whatever they do.
    expect(shares("u-dee", null)).toEqual([]);
    expect(shares(null, 1)).toEqual([]);
    expect(PROVIDER_TYPES.filter(canTreatConditions)).toEqual([
      "clinician",
      "practice",
      "pharmacy",
      "other",
      "aide",
    ]);
  });
});

describe("a place's hours", () => {
  const clinician = { type: "clinician", name: "Dr. Example" } as const;

  it("are one line, and only a place's", () => {
    const place = { type: "place", name: "Riverside Senior Center" } as const;
    expect(providerContentZSchema.parse({ ...place, hours: " Mon to Fri\n8 to 5 " }).hours).toBe(
      "Mon to Fri 8 to 5",
    );
    expect(providerContentZSchema.parse(place).hours).toBeNull();
    expect(issuesOf(providerContentZSchema.safeParse({ ...clinician, hours: "8 to 5" }))).toEqual(["hours"]);
    expect(providerContentZSchema.parse({ ...clinician, hours: "" }).hours).toBeNull();
  });
});

describe("providerCreateZSchema and providerUpdateZSchema", () => {
  it("only take content fields on update", () => {
    expect(providerUpdateZSchema.safeParse({ name: "New name", isPrimary: true }).success).toBe(true);
    expect(providerUpdateZSchema.safeParse({ groupId: randomUUID() }).success).toBe(false);
    expect(providerUpdateZSchema.safeParse({ deletedAt: new Date().toISOString() }).success).toBe(false);
  });
});

describe("isWebsite and parseProviderPhones", () => {
  it("assume https and need a dotted host", () => {
    expect(isWebsite("clinic.example/portal")).toBe(true);
    expect(isWebsite("http://clinic.example")).toBe(true);
    expect(isWebsite("localhost")).toBe(false);
    expect(isWebsite("ftp://clinic.example")).toBe(false);
  });

  it("read phones from jsonb or JSON text, and treat junk as none", () => {
    const phones = [{ label: "Office", number: "555 0100" }];
    expect(parseProviderPhones(phones)).toEqual(phones);
    expect(parseProviderPhones(JSON.stringify(phones))).toEqual(phones);
    expect(parseProviderPhones("{")).toEqual([]);
    expect(parseProviderPhones(null)).toEqual([]);
  });
});
