import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONNECTOR_TOOLS } from "./tools";

// The files the Claude and ChatGPT directory applications are made from, held
// to what each vendor's form refuses: over-long texts, a wrong number of test
// cases, a tool that doesn't exist, an insecure address or a credential.

const packFile = (path: string) => new URL(`../../../../ops/directories/${path}`, import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(packFile(path), "utf8"));

type Claude = { name: string; oneLiner: string; description: string; supportUrl: string };
type Plugin = {
  description: string;
  extensions: {
    "com.openai": {
      interface: {
        displayName: string;
        shortDescription: string;
        longDescription: string;
        defaultPrompt: string[];
        supportURL: string;
      };
      review: { test_cases: { positive: { tools_triggered: string }[]; negative: unknown[] } };
    };
  };
};

const claude = read("claude.json") as Claude;
const plugin = read("chatgpt/plugin.json") as Plugin;
const mcp = read("chatgpt/mcp.json");
const openai = plugin.extensions["com.openai"];

/** Every key and value in a parsed JSON file, at any depth. */
const entries = (value: unknown): [string, unknown][] =>
  typeof value === "object" && value !== null
    ? Object.entries(value).flatMap(([key, child]) => [[key, child], ...entries(child)])
    : [];

describe("the directory applications", () => {
  it("fit ChatGPT's limits", () => {
    const listing = openai.interface;
    expect(listing.displayName.length).toBeLessThanOrEqual(30);
    expect(listing.shortDescription.length).toBeLessThanOrEqual(30);
    expect(listing.longDescription.length).toBeLessThanOrEqual(4000);
    expect(plugin.description.length).toBeLessThanOrEqual(1024);
    expect(listing.defaultPrompt.length).toBeLessThanOrEqual(3);
    for (const prompt of listing.defaultPrompt) expect(prompt.length).toBeLessThanOrEqual(128);
  });

  it("fit Claude's limits", () => {
    expect(claude.name.length).toBeLessThanOrEqual(100);
    expect(claude.oneLiner.length).toBeLessThanOrEqual(200);
    expect(claude.description.length).toBeLessThanOrEqual(2000);
  });

  it("give ChatGPT its test cases, naming only tools that exist", () => {
    const { positive, negative } = openai.review.test_cases;
    expect(positive).toHaveLength(5);
    expect(negative).toHaveLength(3);
    const known = CONNECTOR_TOOLS.map((tool) => tool.name);
    // One string per case, its tools separated by commas.
    for (const tool of positive.flatMap((testCase) => testCase.tools_triggered.split(", ")))
      expect(known).toContain(tool);
  });

  it("use only https addresses and carry no credentials", () => {
    const all = [claude, plugin, mcp].flatMap(entries);
    for (const [key, value] of all) {
      expect(["test_credentials", "reviewer_instructions", "headers"]).not.toContain(key);
      if (typeof value === "string" && (/url$/i.test(key) || value.includes("://")))
        expect(value).toMatch(/^https:\/\//);
    }
  });

  it("send people who need help to Contact, not the fundraising page", () => {
    expect(claude.supportUrl).toBe("https://caretook.com/contact");
    expect(openai.interface.supportURL).toBe("https://caretook.com/contact");
  });

  it("name only files that are in ChatGPT's pack", () => {
    const paths = entries(plugin).flatMap(([, value]) =>
      typeof value === "string" && value.startsWith("./") ? [value] : [],
    );
    expect(paths).not.toHaveLength(0);
    const missing = paths.filter(
      (path) => !statSync(packFile(`chatgpt/${path}`), { throwIfNoEntry: false })?.isFile(),
    );
    expect(missing).toEqual([]);
  });
});
