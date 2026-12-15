import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as client from "./index";
import esApp from "./es/text-es-app";
import esPublic from "./es/text-es-public";
import { ENGLISH } from "./server";

// `errors` and `labels` load with the Spanish, so screens don't import their English.
const WITH_SPANISH = ["errors", "labels"];
// Signed-out pages load these; `emails` and `calendar` are for servers.
const SIGNED_OUT = [
  "auth",
  "common",
  "connectPage",
  "consents",
  "errors",
  "joining",
  "marketing",
  "publicForms",
];
const SERVER_ONLY = ["calendar", "emails"];

const names = readdirSync(new URL("en/", import.meta.url))
  .map((file) => file.replace(/\.ts$/, ""))
  .sort();

describe("the namespaces", () => {
  it("are registered once, each named after its file", () => {
    expect(ENGLISH.map(({ ns }) => ns).sort()).toEqual(names);
  });

  it.each(names.filter((name) => !WITH_SPANISH.includes(name)))("are exported for screens: %s", (name) => {
    expect(client).toHaveProperty(name, expect.objectContaining({ ns: name }));
  });

  it("load with the pages that need them, the servers' with none", () => {
    expect(esPublic.map(({ ns }) => ns).sort()).toEqual(SIGNED_OUT);
    expect(esApp.map(({ ns }) => ns).sort()).toEqual(
      names.filter((name) => !SIGNED_OUT.includes(name) && !SERVER_ONLY.includes(name)),
    );
  });
});
