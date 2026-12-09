#!/usr/bin/env node
// The quarantine's stale-entry check on a tree: `node scripts/ci/quarantine-check.mjs <tree>`,
// risa.json's hooks.quarantineCheck. Risa runs it on a scratch tree of the trunk with a
// would-be quarantine list before it lists a new entry. Each entry must name an existing
// test file and a test that file declares, as lists.test.mjs requires of the repo's list.
// Exit 0: the list is good. Exit 1: it isn't, one line per bad entry (or the parse error).
// Exit 2: no tree to check, a check that didn't run.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { readLists, staleEntries } from "./lists.mjs";

/**
 * The quarantine entries in the tree at ROOT that name nothing, one line each.
 * @param {string} root
 */
export async function staleQuarantine(root) {
  const { quarantine } = await readLists(root);
  const files = quarantine.map((e) => e.file).filter((file) => existsSync(join(root, file)));
  return staleEntries({ brakes: [], quarantine }, files, (file) => readFileSync(join(root, file), "utf8"));
}

/** @param {string[]} argv */
async function main([tree]) {
  if (!tree || !existsSync(tree) || !statSync(tree).isDirectory()) {
    console.error("usage: quarantine-check.mjs <tree>: a checkout to check");
    return 2;
  }
  /** @type {string[]} */
  let stale;
  try {
    stale = await staleQuarantine(resolve(tree));
  } catch (error) {
    console.log(error instanceof Error ? error.message : String(error));
    return 1;
  }
  for (const line of stale) console.log(line);
  return stale.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  process.exitCode = await main(process.argv.slice(2));
