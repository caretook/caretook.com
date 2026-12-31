#!/usr/bin/env node
// What the iPhone app says it collects, from one place: the App Privacy table
// in ops/app-store.md, whose answers also go into Apple's form.
//
//   node scripts/build/app-privacy.mjs           write the table's answers into the app's privacy file
//   node scripts/build/app-privacy.mjs --check   fail when the file says something else
//
// It writes only the NSPrivacyCollectedDataTypes array of
// apps/web/ios/App/App/PrivacyInfo.xcprivacy: never edit that part by hand.
// The key names are Apple's own (App Privacy Configuration,
// NSPrivacyCollectedDataType and NSPrivacyCollectedDataTypePurposes, read 2026-12-30).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
export const STORE_FILE = at("ops/app-store.md");
export const PRIVACY_FILE = at("apps/web/ios/App/App/PrivacyInfo.xcprivacy");

/** Each data type in Apple's form, in its order, and its key's ending. */
export const DATA_TYPES = {
  Name: "Name",
  "Email Address": "EmailAddress",
  "Phone Number": "PhoneNumber",
  "Physical Address": "PhysicalAddress",
  "Other User Contact Info": "OtherUserContactInfo",
  Health: "Health",
  Fitness: "Fitness",
  "Payment Info": "PaymentInfo",
  "Credit Info": "CreditInfo",
  "Other Financial Info": "OtherFinancialInfo",
  "Precise Location": "PreciseLocation",
  "Coarse Location": "CoarseLocation",
  "Sensitive Info": "SensitiveInfo",
  Contacts: "Contacts",
  "Emails or Text Messages": "EmailsOrTextMessages",
  "Photos or Videos": "PhotosorVideos",
  "Audio Data": "AudioData",
  "Gameplay Content": "GameplayContent",
  "Customer Support": "CustomerSupport",
  "Other User Content": "OtherUserContent",
  "Browsing History": "BrowsingHistory",
  "Search History": "SearchHistory",
  "User ID": "UserID",
  "Device ID": "DeviceID",
  "Purchase History": "PurchaseHistory",
  "Product Interaction": "ProductInteraction",
  "Advertising Data": "AdvertisingData",
  "Other Usage Data": "OtherUsageData",
  "Crash Data": "CrashData",
  "Performance Data": "PerformanceData",
  "Other Diagnostic Data": "OtherDiagnosticData",
  "Environment Scanning": "EnvironmentScanning",
  Hands: "Hands",
  Head: "Head",
  "Other Data Types": "OtherDataTypes",
};

export const PURPOSES = {
  "Third-Party Advertising": "ThirdPartyAdvertising",
  "Developer's Advertising or Marketing": "DeveloperAdvertising",
  Analytics: "Analytics",
  "Product Personalization": "ProductPersonalization",
  "App Functionality": "AppFunctionality",
  "Other Purposes": "Other",
};

const yesNo = (word, where) => {
  if (word !== "Yes" && word !== "No") throw new Error(`${where}: "${word}" is neither Yes nor No`);
  return word === "Yes";
};
const keyOf = (keys, name, where) => {
  if (!Object.hasOwn(keys, name)) throw new Error(`${where}: "${name}" isn't one of Apple's names`);
  return keys[name];
};

/**
 * The table's answers: a row per data type Apple's form names, in its order.
 * Columns: data type, collected, linked, tracking, purposes, what it is here.
 */
export function privacyAnswers(markdown) {
  const section = /^### The table\n([\s\S]*?)(?=^#|(?![\s\S]))/m.exec(markdown)?.[1];
  if (!section) throw new Error('ops/app-store.md has no "### The table"');
  const rows = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
  const answers = rows.map(([type, collected, linked, tracking, purposes]) => {
    keyOf(DATA_TYPES, type, "The App Privacy table");
    if (!yesNo(collected, type)) {
      if (linked !== "-" || tracking !== "-" || purposes !== "-")
        throw new Error(`${type}: not collected, so the other answers are "-"`);
      return { type, collected: false };
    }
    const named = purposes.split(",").map((purpose) => purpose.trim());
    named.forEach((purpose) => keyOf(PURPOSES, purpose, type));
    return {
      type,
      collected: true,
      linked: yesNo(linked, type),
      tracking: yesNo(tracking, type),
      purposes: named,
    };
  });
  const names = answers.map(({ type }) => type);
  if (names.join() !== Object.keys(DATA_TYPES).join())
    throw new Error("The App Privacy table needs one row for each of Apple's data types, in its form's order");
  return answers;
}

const KEY = "NSPrivacyCollectedDataType";
const entry = ({ type, linked, tracking, purposes }) => `		<dict>
			<key>${KEY}</key>
			<string>${KEY}${DATA_TYPES[type]}</string>
			<key>${KEY}Linked</key>
			<${linked}/>
			<key>${KEY}Tracking</key>
			<${tracking}/>
			<key>${KEY}Purposes</key>
			<array>
${purposes.map((purpose) => `				<string>${KEY}Purpose${PURPOSES[purpose]}</string>`).join("\n")}
			</array>
		</dict>`;

/** The privacy file with the table's answers in it; the rest of it as it was. */
export function privacyFile(plist, markdown) {
  const collected = privacyAnswers(markdown).filter((answer) => answer.collected);
  const start = `	<key>${KEY}s</key>\n	<array>\n`;
  const from = plist.indexOf(start);
  const to = plist.indexOf("\n	</array>", from);
  if (from < 0 || to < 0) throw new Error(`The privacy file has no ${KEY}s array`);
  return plist.slice(0, from + start.length) + collected.map(entry).join("\n") + plist.slice(to);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const now = readFileSync(PRIVACY_FILE, "utf8");
  const next = privacyFile(now, readFileSync(STORE_FILE, "utf8"));
  if (now === next) console.log("The privacy file says what the table says.");
  else if (process.argv.includes("--check")) {
    console.error("The privacy file differs from ops/app-store.md: run node scripts/build/app-privacy.mjs");
    process.exitCode = 1;
  } else {
    writeFileSync(PRIVACY_FILE, next);
    console.log(`Wrote ${PRIVACY_FILE}`);
  }
}
