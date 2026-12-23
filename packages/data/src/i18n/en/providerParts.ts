import { defineNamespace } from "../namespace";

// Providers' shared pieces.
export const providerParts = defineNamespace("providerParts", {
  primary: "Primary",
  // The care recipient's home, listed among the places.
  home: { name: "{{name}}'s home", kind: "Home" },
  // The pickers, by who is being picked.
  picker: {
    provider: {
      find: "Find a provider",
      clear: "Clear the provider",
      add: 'Add "{{name}}" as a new provider',
      chosen: "Chosen provider",
      remove: "Remove provider",
    },
    prescriber: {
      find: "Find a prescriber",
      clear: "Clear the prescriber",
      add: 'Add "{{name}}" as a new prescriber',
      chosen: "Chosen prescriber",
      remove: "Remove prescriber",
    },
    pharmacy: {
      find: "Find a pharmacy",
      clear: "Clear the pharmacy",
      add: 'Add "{{name}}" as a new pharmacy',
      chosen: "Chosen pharmacy",
      remove: "Remove pharmacy",
    },
    place: {
      find: "Find a place",
      clear: "Clear the place",
      add: 'Add "{{name}}" as a new place',
      chosen: "Chosen place",
      remove: "Remove place",
    },
    removeNamed: "Remove {{name}}",
    // A provider added by name, before the form is saved.
    unsaved: "{{name}} (new)",
  },
  // The @ popup's last row.
  mention: {
    add: 'Add "{{name}}" as a provider',
  },
  phones: {
    title: "Phone numbers",
    label: "Phone {{number}} label",
    number: "Phone {{number}} number",
    remove: "Remove phone {{number}}",
    labelHint: "Label",
    // The label box's list when no usual label matches what was typed: it's kept as typed.
    labelAsTyped: "Kept as you typed it",
    numberHint: "(555) 010-0000",
    add: "Add a phone number",
    full: "{{number}} numbers is the most",
  },
  form: {
    kind: "Kind",
    // A new one is a person or a place.
    side: "Person or place",
    moreDetails: "More details",
    phone: "Phone",
    // Someone or somewhere saved by name alone, whose kind nobody has said.
    kindNotSet: "Not set",
    name: "Name",
    worksAt: "Works at",
    placesChips: "Places they work at",
    addPlace: "Add a place they work at",
    noOtherPlaces: "No other places",
    email: "Email",
    address: "Address",
    website: "Website",
    hours: "Hours",
    hoursHint: "e.g. Mon to Fri, 8:00 AM to 5:00 PM",
    websiteHint: "e.g. clinic.example",
    status: "Status",
    primaryHelp: "Marked with a star and offered first",
    pastHelp: "No longer seen; listed under Past providers",
    delete: "Delete provider",
    add: "Add provider",
    // What the specialty field is called, and the examples, by type.
    specialty: {
      clinician: "Specialty",
      practice: "Kind of place",
      pharmacy: "Kind of pharmacy",
      lab: "Kind of lab",
      other: "Role",
      aide: "Role",
      relative: "Relationship",
      friend: "Relationship",
      neighbor: "Relationship",
      person: "Relationship",
      place: "Kind of place",
    },
    specialtyHint: {
      clinician: "e.g. Cardiology",
      practice: "e.g. Family medicine clinic",
      pharmacy: "e.g. Retail, mail order",
      lab: "e.g. Blood tests, imaging",
      other: "e.g. Case manager",
      aide: "e.g. Home health aide",
      relative: "e.g. Cousin",
      friend: "e.g. Friend from church",
      neighbor: "e.g. Next door",
      person: "e.g. Family friend",
      place: "e.g. Senior center",
    },
    nameHint: {
      clinician: "e.g. Dr. Jane Smith",
      practice: "e.g. Westside Family Medicine",
      pharmacy: "e.g. Main Street Pharmacy",
      lab: "e.g. Riverside Lab",
      other: "e.g. Insurance nurse line",
      aide: "e.g. Maria Reyes",
      relative: "e.g. Aunt Rosa",
      friend: "e.g. Sam Ortiz",
      neighbor: "e.g. Sam next door",
      person: "e.g. Sam",
      place: "e.g. Riverside Senior Center",
    },
  },
});
