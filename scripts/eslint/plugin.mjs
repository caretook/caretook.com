// @ts-check
// Caretook's local ESLint rules (no dependency): the component-test harness's habits (B-275,
// B-276). eslint.config.js turns them on for apps/web's component tests, apps/web/test/ and the
// `*World.tsx` files. A real exception carries
// `// eslint-disable-next-line caretook/<rule> -- <reason>`. Tests: rules.test.mjs.
// The kit's guard (`no-kit-classes`, `kitGuard`) runs on the web app's source; its lists: kit-guard.mjs.
// The role guard (`no-role-names`, `roleGuard`) runs on every source file; its lists: role-guard.mjs.
// Rules held to per-file ceilings (`ceilingRules`) wrap with ceiling.mjs's `withCeiling`.
// `typed-device-rows` (typed-device-rows.mjs) runs on the web app's source, held to its ceilings.
// `no-wall-clock` (no-wall-clock.mjs) runs on every Vitest test file, held to its ceilings.
// `caretook/platform-boundary` (`platformGuard`) runs on the app's and the packages' source; its sides:
// platform-map.mjs, its list: platform-crossings.json.
// `ordered-reads` (ordered-reads.mjs) runs on the TypeScript tests and the app's device queries,
// held to its ceilings.

import i18next from "eslint-plugin-i18next";
import { loadCeilings, withCeiling } from "./ceiling.mjs";
import { isKitClassExempt } from "./kit-guard.mjs";
import { GROUP_ROLE_NAMES, isRoleNameExempt } from "./role-guard.mjs";
import { TEST_FILES, TRANSLATED_FILES, UNTRANSLATED, WORD_ATTRIBUTES } from "./text-guard.mjs";
import { noWallClock } from "./no-wall-clock.mjs";
import { orderedReads } from "./ordered-reads.mjs";
import { loadCrossings, platformBoundary } from "./platform-boundary.mjs";
import { isChecked, sideOf } from "./platform-map.mjs";
import { typedDeviceRows } from "./typed-device-rows.mjs";

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */
/** @typedef {import("estree").Node} Node */
/** @typedef {import("estree").CallExpression} CallExpression */

/** The harness waits (apps/web/test/found.ts), each on its one `WAIT_TIMEOUT`. */
const HARNESS_WAITS = new Set(["found", "waitUntil", "stopsMoving"]);

/** `expect.<name>(…)`'s name, else null. */
const expectMethod = (/** @type {CallExpression} */ call) =>
  call.callee.type === "MemberExpression" &&
  call.callee.object.type === "Identifier" &&
  call.callee.object.name === "expect" &&
  call.callee.property.type === "Identifier"
    ? call.callee.property.name
    : null;

const calleeName = (/** @type {CallExpression} */ call) =>
  call.callee.type === "Identifier" ? call.callee.name : null;

/** Whether `node` is an object literal with a `timeout` key. */
const hasTimeoutKey = (/** @type {Node} */ node) =>
  node.type === "ObjectExpression" &&
  node.properties.some(
    (p) =>
      p.type === "Property" &&
      !p.computed &&
      ((p.key.type === "Identifier" && p.key.name === "timeout") ||
        (p.key.type === "Literal" && p.key.value === "timeout")),
  );

const isNumber = (/** @type {Node} */ node) =>
  (node.type === "Literal" && typeof node.value === "number") ||
  (node.type === "BinaryExpression" && isNumber(/** @type {Node} */ (node.left)) && isNumber(node.right));

const FUNCTIONS = new Set(["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"]);

/**
 * The first TypeScript non-null assertion (`x!`) in an expression, not looking inside functions (a
 * read inside `found(() => …)` or `expect.poll(() => …)` is retried, so its `!` is only "not yet").
 * @param {any} node
 * @returns {any}
 */
function findNonNull(node) {
  if (!node || typeof node.type !== "string" || FUNCTIONS.has(node.type)) return null;
  if (node.type === "TSNonNullExpression") return node;
  for (const key of Object.keys(node)) {
    if (key === "parent" || key === "loc" || key === "range") continue;
    const value = node[key];
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child === "object" && typeof child.type === "string") {
        const hit = findNonNull(child);
        if (hit) return hit;
      }
    }
  }
  return null;
}

/** @type {RuleModule} */
const noCallTimeout = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "No per-call milliseconds on found, waitUntil, stopsMoving, expect.poll or expect.element: they share WAIT_TIMEOUT (apps/web/test/found.ts).",
    },
    schema: [],
    messages: {
      timeout:
        "{{ name }} waits the harness's one timeout (WAIT_TIMEOUT, apps/web/test/found.ts): drop the milliseconds. A slow machine is handled there, not per call.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const method = expectMethod(node);
        const name =
          method === "poll" || method === "element"
            ? `expect.${method}`
            : HARNESS_WAITS.has(calleeName(node) ?? "")
              ? calleeName(node)
              : null;
        if (!name) return;
        node.arguments.slice(1).forEach((arg, i) => {
          // stopsMoving(read, ms) takes its timeout second; the others an options object.
          const positional = name === "stopsMoving" && i === 0;
          if (hasTimeoutKey(arg) || isNumber(arg) || positional) {
            context.report({ node: arg, messageId: "timeout", data: { name } });
          }
        });
      },
    };
  },
};

/** @type {RuleModule} */
const noNonNullUserEvent = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No non-null (`!`) read as a userEvent argument: it reads the page once, too early under load.",
    },
    schema: [],
    messages: {
      nonNull:
        "A `!` read passed to userEvent can run before the element is there. Pass a locator (getByRole, getByCss from test/locators.ts) or `await found(() => …)`.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.object.type !== "Identifier" ||
          callee.object.name !== "userEvent"
        )
          return;
        for (const arg of node.arguments) {
          const hit = findNonNull(arg);
          if (hit) context.report({ node: hit, messageId: "nonNull" });
        }
      },
    };
  },
};

/** @type {RuleModule} */
const noNonNullInExpect = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No non-null (`!`) read inside expect(…): it reads the page once and throws a TypeError instead of failing the assertion.",
    },
    schema: [],
    messages: {
      nonNull:
        "A `!` read inside expect(…) reads once and can run too early. Use expect.element(locator), expect.poll(() => …), or `await found(() => …)` first.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const method = expectMethod(node);
        const plain = calleeName(node) === "expect";
        if (!plain && method !== "soft" && method !== "element") return;
        for (const arg of node.arguments) {
          const hit = findNonNull(arg);
          if (hit) context.report({ node: hit, messageId: "nonNull" });
        }
      },
    };
  },
};

const SLEEP_HELPERS = new Set(["sleep", "wait", "delay", "pause"]);

/** @type {RuleModule} */
const noFixedSleep = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No fixed sleep (a setTimeout in a promise, or a sleep/wait/delay/pause(ms) helper): wait on the thing.",
    },
    schema: [],
    messages: {
      sleep:
        "A fixed sleep is too short under load and too long otherwise. Wait on the thing: expect.element, expect.poll, waitUntil, found or device.settle() (apps/web/test/).",
    },
  },
  create(context) {
    /** Executors of `new Promise(…)`, innermost last. */
    const executors = /** @type {Node[]} */ ([]);
    const enter = (/** @type {any} */ node) => {
      const parent = node.parent;
      if (
        parent?.type === "NewExpression" &&
        parent.callee.type === "Identifier" &&
        parent.callee.name === "Promise" &&
        parent.arguments[0] === node
      )
        executors.push(node);
    };
    const leave = (/** @type {any} */ node) => {
      if (executors.at(-1) === node) executors.pop();
    };
    return {
      ArrowFunctionExpression: enter,
      "ArrowFunctionExpression:exit": leave,
      FunctionExpression: enter,
      "FunctionExpression:exit": leave,
      CallExpression(node) {
        const name = calleeName(node);
        if (name === "setTimeout" && executors.length > 0) {
          context.report({ node, messageId: "sleep" });
        } else if (
          name &&
          SLEEP_HELPERS.has(name) &&
          node.arguments.length === 1 &&
          isNumber(/** @type {Node} */ (node.arguments[0]))
        ) {
          // sleep(200), pause(300): a helper waiting a fixed time (not a `wait(id, until)` of its own).
          context.report({ node, messageId: "sleep" });
        } else if (name === "setTimeout" && /** @type {any} */ (node).parent?.type === "AwaitExpression") {
          // node:timers/promises' setTimeout(ms).
          context.report({ node, messageId: "sleep" });
        }
      },
    };
  },
};

/** A word that says a several-word string is classes rather than prose. */
const UTILITY_WORDS = new Set(
  "absolute block border collapse contents fixed flex grid grow hidden inline invisible italic relative rounded shadow shrink static sticky truncate underline uppercase visible".split(
    " ",
  ),
);
const CLASS_TOKEN = /^[!a-z0-9\0:_/.%#&=,*>~+()[\]-]+$/;
const BARE_KIT_WORD = new Set(["card", "badge", "alert"]);

/** A class token without its variants (`sm:`, `hover:`) and `!` marks. */
const baseToken = (/** @type {string} */ token) =>
  token.slice(token.lastIndexOf(":") + 1).replace(/^!|!$/g, "");

/**
 * The kit classes in a string. `btn` and any `btn-*`, `badge-*`, `card-*`, `alert-*` always count; a
 * bare `card`, `badge` or `alert` only in a class value, or beside a word that only a class list has
 * (so "insurance card" and `role="alert"` pass). A template's `${}` is a NUL.
 * @param {string} text
 * @param {boolean} inClassValue
 */
export function kitClassHits(text, inClassValue) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const classList =
    inClassValue ||
    (tokens.length > 1 &&
      tokens.every((t) => CLASS_TOKEN.test(t)) &&
      tokens.some(
        (t) => !BARE_KIT_WORD.has(t) && (/[a-z][-:/]|\d/.test(t) || UTILITY_WORDS.has(baseToken(t))),
      ));
  return tokens.filter((token) => {
    const base = baseToken(token);
    return base === "btn" || /^(btn|badge|card|alert)-./.test(base) || (classList && BARE_KIT_WORD.has(base));
  });
}

const isClassName = (/** @type {any} */ node) =>
  (node?.type === "Identifier" || node?.type === "JSXIdentifier") && /classname$/i.test(node.name);

/**
 * Whether a string sits in a class value: a `className` attribute, property, variable or default,
 * through conditionals' branches, `+`, arrays and `.join`. A condition, a comparison, an index or a
 * call's argument is data.
 * @param {any} node
 */
function inClassValue(node) {
  for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
    switch (parent.type) {
      case "JSXAttribute":
        return isClassName(parent.name);
      case "VariableDeclarator":
        return isClassName(parent.id);
      case "AssignmentPattern":
        if (parent.left === child) return false;
        if (isClassName(parent.left)) return true;
        break;
      case "Property":
        if (parent.key === child) return false;
        if (!parent.computed && isClassName(parent.key)) return true;
        break;
      case "ConditionalExpression":
        if (parent.test === child) return false;
        break;
      case "BinaryExpression":
        if (parent.operator !== "+") return false;
        break;
      case "MemberExpression":
        if (parent.object !== child || parent.property.name !== "join") return false;
        break;
      case "CallExpression":
        if (parent.callee !== child) return false;
        break;
      case "JSXExpressionContainer":
      case "LogicalExpression":
      case "ArrayExpression":
      case "ObjectExpression":
      case "TemplateLiteral":
      case "ArrowFunctionExpression":
      case "TSAsExpression":
      case "TSSatisfiesExpression":
        break;
      default:
        return false;
    }
  }
  return false;
}

/** A module path or a type: never a class string. */
const isNotAValue = (/** @type {any} */ node) =>
  [
    "ImportDeclaration",
    "ExportNamedDeclaration",
    "ExportAllDeclaration",
    "ImportExpression",
    "TSLiteralType",
  ].includes(node.parent?.type);

/** @type {RuleModule} */
const noKitClasses = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "No hand-written btn, card, badge or alert classes outside the kit (lists: scripts/eslint/kit-guard.mjs).",
    },
    schema: [],
    messages: {
      kitClass:
        "`{{ tokens }}` is the kit's look: use its Button, Card, Badge, Message or Notice (docs/domain/ui-kit.md, Which to use).",
    },
  },
  create(context) {
    if (isKitClassExempt(context.filename)) return {};
    const check = (/** @type {any} */ node, /** @type {string} */ text) => {
      if (isNotAValue(node)) return;
      const tokens = kitClassHits(text, inClassValue(node));
      if (tokens.length > 0) {
        const shown = tokens.join(" ").replaceAll("\0", "${}");
        context.report({ node, messageId: "kitClass", data: { tokens: shown } });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateLiteral(node) {
        check(node, node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("\0"));
      },
    };
  },
};

const ROLE_NAMES = new Set(GROUP_ROLE_NAMES);

/** A string literal naming a group role. */
const isRoleLiteral = (/** @type {any} */ node) =>
  node?.type === "Literal" && typeof node.value === "string" && ROLE_NAMES.has(node.value);

/** `role`, `myRole`, `m.role`, `member.groupRole`: a name that holds a role. */
const isRoleName = (/** @type {string} */ name) => name === "role" || name.endsWith("Role");
const holdsRole = (/** @type {any} */ node) =>
  (node?.type === "Identifier" && isRoleName(node.name)) ||
  (node?.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier" &&
    isRoleName(node.property.name)) ||
  (node?.type === "ChainExpression" && holdsRole(node.expression));

const EQUALITY = new Set(["===", "!==", "==", "!="]);

/** @type {RuleModule} */
const noRoleNames = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No comparing a group role with a role's name outside the role module: use its checks and sets (lists: scripts/eslint/role-guard.mjs).",
    },
    schema: [],
    messages: {
      roleName:
        "A role's name decides access only in the role module (packages/data/src/constants/roles.ts): use its check (isOwnerRole, isWriterRole, …) or set.",
    },
  },
  create(context) {
    if (isRoleNameExempt(context.filename)) return {};
    return {
      BinaryExpression(node) {
        if (!EQUALITY.has(node.operator)) return;
        const { left, right } = node;
        if ((isRoleLiteral(left) && holdsRole(right)) || (isRoleLiteral(right) && holdsRole(left))) {
          context.report({ node, messageId: "roleName" });
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.property.type === "Identifier" &&
          (callee.property.name === "includes" || callee.property.name === "some") &&
          callee.object.type === "ArrayExpression" &&
          callee.object.elements.some(isRoleLiteral)
        ) {
          context.report({ node, messageId: "roleName" });
        }
      },
    };
  },
};

export const rules = {
  "no-call-timeout": noCallTimeout,
  "no-non-null-user-event": noNonNullUserEvent,
  "no-non-null-in-expect": noNonNullInExpect,
  "no-fixed-sleep": noFixedSleep,
  "no-kit-classes": noKitClasses,
  "no-role-names": noRoleNames,
  "platform-boundary": platformBoundary({ sideOf, isChecked, crossings: loadCrossings() }),
  // Held to its ceilings (`ceilingRules`).
  "typed-device-rows": withCeiling(typedDeviceRows, loadCeilings("typed-device-rows")),
  "no-wall-clock": withCeiling(noWallClock, loadCeilings("no-wall-clock")),
  "ordered-reads": withCeiling(orderedReads, loadCeilings("ordered-reads")),
};

/** @type {import("eslint").ESLint.Plugin} */
const plugin = { meta: { name: "caretook" }, rules };

/** React Aria stays inside the kit and `ui/`, and kit classes stay out of swept areas. For eslint.config.js. */
export const kitGuard = [
  {
    files: ["apps/web/app/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*World.tsx"],
    plugins: { caretook: plugin },
    rules: { "caretook/no-kit-classes": "error" },
  },
  {
    files: ["apps/web/app/**/*.{ts,tsx}"],
    ignores: ["apps/web/app/components/ui/**", "**/*.test.{ts,tsx}", "**/*World.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react-aria",
                "react-aria/*",
                "react-aria-components",
                "react-aria-components/*",
                "react-stately",
                "react-stately/*",
                "@react-aria/*",
                "@react-stately/*",
              ],
              message:
                "Only the kit (packages/ui) and components/ui import React Aria: use the kit (docs/domain/ui-kit.md).",
            },
          ],
        },
      ],
    },
  },
];

/** Role names stay in the role module. For eslint.config.js. */
export const roleGuard = [
  {
    files: ["**/*.{ts,tsx,js,mjs,cjs}"],
    plugins: { caretook: plugin },
    rules: { "caretook/no-role-names": "error" },
  },
];

/** Platform, shared and product code stay apart (the rule skips tests and seeds). For eslint.config.js. */
export const platformGuard = [
  {
    files: ["packages/*/src/**/*.{ts,tsx}", "apps/web/app/**/*.{ts,tsx}"],
    plugins: { caretook: plugin },
    rules: { "caretook/platform-boundary": "error" },
  },
];

/** A translated file's words come from the catalogs. For eslint.config.js. */
export const textGuard = [
  {
    files: TRANSLATED_FILES,
    ignores: [...TEST_FILES, ...UNTRANSLATED.map(({ path }) => path)],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          // JSX text, strings in `{…}`, and the attributes that hold words (no others: `include` alone).
          mode: "jsx-only",
          "jsx-attributes": { include: WORD_ATTRIBUTES, exclude: [] },
          message: "Words come from the catalogs (useText)",
        },
      ],
    },
  },
];

/**
 * Rules whose kind is already in the code, each wrapped by `withCeiling(rule, loadCeilings(name))`
 * (ceiling.mjs) in `rules`, with the files it runs on (one plugin object: ESLint refuses two
 * different `caretook` plugins on one file). For eslint.config.js.
 * @type {import("eslint").Linter.Config[]}
 */
export const ceilingRules = [
  {
    // A raw device read's row type is built from DeviceRow (typed-device-rows.mjs).
    files: ["apps/web/app/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*World.tsx"],
    plugins: { caretook: plugin },
    rules: { "caretook/typed-device-rows": "error" },
  },
  {
    // A test reads no wall clock (no-wall-clock.mjs).
    files: ["**/*.test.{ts,tsx,mjs}"],
    plugins: { caretook: plugin },
    rules: { "caretook/no-wall-clock": "error" },
  },
  {
    // A read compared or shown in order says its order (ordered-reads.mjs).
    files: ["**/*.test.{ts,tsx}", "apps/web/app/**/*.sync.ts"],
    plugins: { caretook: plugin },
    rules: { "caretook/ordered-reads": "error" },
  },
];

export default plugin;
