import { defineNamespace } from "../namespace";

// The provider wording the /app layout loads. Keep it small: it is in the app budget group.
export const providerShell = defineNamespace("providerShell", {
  call: "Call {{name}}",
  callNumber: "Call {{name}}, {{label}}",
  text: "Text {{name}}",
  textNumber: "Text {{name}}, {{label}}",
  email: "Email {{name}}",
  map: "Open {{name}}'s address in maps",
  website: "Open {{name}}'s website",
  past: "Past",
  // The phone labels the provider form offers: saved in English, shown translated.
  phone: {
    office: "Office",
    mobile: "Mobile",
    frontDesk: "Front desk",
    nurseLine: "Nurse line",
    afterHours: "After hours",
    refills: "Refills",
    fax: "Fax",
  },
});
