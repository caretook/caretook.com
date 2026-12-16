import { defineNamespace } from "../namespace";

// Providers' shared pieces.
export const providerParts = defineNamespace("providerParts", {
  primary: "Primary",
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
    customLabel: "Phone {{number}} custom label",
    number: "Phone {{number}} number",
    remove: "Remove phone {{number}}",
    noLabel: "No label",
    custom: "Custom",
    labelHint: "Label",
    numberHint: "(555) 010-0000",
    add: "Add a phone number",
    full: "{{number}} numbers is the most",
  },
  form: {
    sections: "Provider sections",
    essentials: "Essentials",
    more: "More",
    type: "Type",
    name: "Name",
    practice: "Practice",
    practiceNone: "None",
    practicePharmacy: "{{name}} (pharmacy)",
    practiceRemoved: "(removed practice)",
    email: "Email",
    address: "Address",
    website: "Website",
    websiteHint: "e.g. clinic.example",
    status: "Status",
    primaryHelp: "Pinned at the top of the list",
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
    },
    specialtyHint: {
      clinician: "e.g. Cardiology",
      practice: "e.g. Family medicine clinic",
      pharmacy: "e.g. Retail, mail order",
      lab: "e.g. Blood tests, imaging",
      other: "e.g. Home health aide",
    },
    nameHint: {
      clinician: "e.g. Dr. Jane Smith",
      practice: "e.g. Westside Family Medicine",
      pharmacy: "e.g. Main Street Pharmacy",
      lab: "e.g. Riverside Lab",
      other: "e.g. Sam (neighbor)",
    },
  },
});
