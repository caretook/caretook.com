// @ts-check
// `ordered-reads`: a read compared or shown in order says its order. Postgres and SQLite promise
// no row order without ORDER BY, so a read with none can come back in any order.
//
// In a test file: `expect(x).toEqual(y)` or `toStrictEqual(y)` where `x` is an awaited Drizzle
// select chain or `findMany` with no `orderBy` (directly, through a `const`, through a function in
// the same file that returns one, or mapped or filtered from one), and `y` is an array literal of
// two or more items or another such read. A one-row array, `expect.arrayContaining` or a sorted
// copy is fine. A called function is the one the call's name is bound to in its scope.
// In a device-query file (`*.sync.ts`): a SQL string that starts with SELECT or WITH and has no
// ORDER BY of its own (outside parentheses; a string opening with one is a subquery), unless it
// has `LIMIT 1`, has no FROM, selects only aggregates of its own (not a subquery's) with no
// GROUP BY, picks one row by a top-level `WHERE id = ?` (one table, no OR, JOIN or CTE), or is
// read by a one-row reader (`getOptional`, `get`); and a
// Drizzle select chain with no `.orderBy`, unless it has `.limit(1)` or `.get()`, or is a
// subquery.
// Held to per-file ceilings (ceiling.mjs). Tests: orderedReads.test.mjs.

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */
/** @typedef {import("eslint").Rule.RuleContext} RuleContext */

const COMPARERS = new Set(["toEqual", "toStrictEqual"]);
/** Calls on a read's rows that keep their order: the result is as unordered as the read. */
const KEEP_ORDER = new Set(["map", "filter", "flatMap"]);
/** Chain links a subquery has, or the operator calls that take one. */
const SUBQUERY_LINKS = new Set(["as"]);
const SUBQUERY_CALLS = new Set(["inArray", "notInArray", "exists", "notExists"]);
const ONE_ROW_READERS = new Set(["get", "getOptional"]);
const AGGREGATE = /\b(COUNT|SUM|TOTAL|MIN|MAX|AVG|GROUP_CONCAT|JSON_GROUP_ARRAY|JSON_GROUP_OBJECT)\s*\(/i;

const isTestFile = (/** @type {string} */ filename) => /\.test\.tsx?$/.test(filename);
const isDeviceFile = (/** @type {string} */ filename) => /\.sync\.ts$/.test(filename);

/** A node with any parentheses, `await`s and TS wrappers (`as`, `!`) taken off. */
function unwrap(/** @type {any} */ node) {
  while (
    node &&
    (node.type === "AwaitExpression" ||
      node.type === "TSAsExpression" ||
      node.type === "TSNonNullExpression" ||
      node.type === "TSSatisfiesExpression" ||
      node.type === "ChainExpression")
  ) {
    node = node.type === "AwaitExpression" ? node.argument : node.expression;
  }
  return node;
}

/**
 * The links of a call chain from its end, `a.b(…).c(…)` → [{ name: "c", call }, { name: "b", call }].
 * @returns {{ name: string; call: any }[]}
 */
function chainLinks(/** @type {any} */ node) {
  const links = [];
  while (node?.type === "CallExpression" && node.callee.type === "MemberExpression") {
    const { property } = node.callee;
    if (node.callee.computed || property.type !== "Identifier") break;
    links.push({ name: property.name, call: node });
    node = node.callee.object;
  }
  return links;
}

const isLimitOne = (/** @type {any} */ call) =>
  call.arguments.length === 1 && call.arguments[0].type === "Literal" && call.arguments[0].value === 1;

/** Whether a chain's links are a Drizzle select with no `orderBy`. */
function isUnorderedSelect(/** @type {{ name: string; call: any }[]} */ links) {
  const names = links.map((l) => l.name);
  return (
    (names.includes("select") || names.includes("selectDistinct")) &&
    names.includes("from") &&
    !names.includes("orderBy")
  );
}

/** Whether a chain ends in `findMany` with no `orderBy` (none given, or an object without one). */
function isUnorderedFindMany(/** @type {{ name: string; call: any }[]} */ links) {
  if (links[0]?.name !== "findMany") return false;
  const [options] = links[0].call.arguments;
  if (!options) return true;
  if (options.type !== "ObjectExpression") return false;
  return !options.properties.some(
    (/** @type {any} */ p) =>
      p.type === "SpreadElement" ||
      (p.type === "Property" &&
        ((p.key.type === "Identifier" && p.key.name === "orderBy") ||
          (p.key.type === "Literal" && p.key.value === "orderBy"))),
  );
}

/** The tests' half: expected arrays compared with unordered reads. */
function createTests(/** @type {RuleContext} */ context) {
  const { sourceCode } = context;
  /** Each function in the file by the name it's bound to (declared, a `const`, or a property). */
  /** @type {Map<string, any[]>} */
  const functions = new Map();
  /** @type {any[]} */
  const comparisons = [];

  const addFunction = (/** @type {string} */ name, /** @type {any} */ fn) => {
    if (!fn || !/^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/.test(fn.type)) return;
    functions.set(name, [...(functions.get(name) ?? []), fn]);
  };

  /** A function's returned expressions, not its inner functions'. */
  function returned(/** @type {any} */ fn) {
    if (fn.body.type !== "BlockStatement") return [fn.body];
    /** @type {any[]} */
    const found = [];
    const visit = (/** @type {any} */ node) => {
      if (!node || typeof node.type !== "string") return;
      if (node.type === "ReturnStatement") {
        if (node.argument) found.push(node.argument);
        return;
      }
      if (/Function/.test(node.type)) return;
      for (const key of sourceCode.visitorKeys[node.type] ?? []) {
        const child = node[key];
        if (Array.isArray(child)) child.forEach(visit);
        else visit(child);
      }
    };
    fn.body.body.forEach(visit);
    return found;
  }

  /** The variable an identifier names in its scope, or null for a global. */
  function variableOf(/** @type {any} */ id) {
    let scope = sourceCode.getScope(id);
    while (scope) {
      const variable = scope.set.get(id.name);
      if (variable) return variable;
      scope = scope.upper;
    }
    return null;
  }

  /** The `const` an identifier names, as its initial value; null for anything else. */
  function constValue(/** @type {any} */ id) {
    const variable = variableOf(id);
    const def = variable?.defs[0];
    if (
      variable?.defs.length === 1 &&
      def.type === "Variable" &&
      def.parent.kind === "const" &&
      def.node.id.type === "Identifier"
    )
      return def.node.init;
    return null;
  }

  /**
   * The functions a called name can be: the one its binding declares, else (a destructured name,
   * a parameter, an import) every function in the file bound to that name.
   */
  function calledFunctions(/** @type {any} */ id) {
    const variable = variableOf(id);
    if (variable?.defs.length === 1) {
      const [def] = variable.defs;
      if (def.type === "FunctionName") return [def.node];
      if (def.type === "Variable" && def.node.id.type === "Identifier") {
        const init = unwrap(def.node.init);
        return init && /^(ArrowFunctionExpression|FunctionExpression)$/.test(init.type) ? [init] : [];
      }
    }
    return functions.get(id.name) ?? [];
  }

  /**
   * Whether an expression is the rows of a read with no order.
   * @param {any} expr
   * @param {Set<any>} seen the consts and functions on the current path
   * @returns {boolean}
   */
  function unordered(expr, seen) {
    const node = unwrap(expr);
    if (!node) return false;
    if (node.type === "Identifier") {
      const init = constValue(node);
      if (!init || seen.has(init)) return false;
      seen.add(init);
      try {
        return unordered(init, seen);
      } finally {
        seen.delete(init);
      }
    }
    if (node.type !== "CallExpression") return false;
    const links = chainLinks(node);
    if (isUnorderedSelect(links) || isUnorderedFindMany(links)) return true;
    if (links.length > 0 && KEEP_ORDER.has(links[0].name)) return unordered(node.callee.object, seen);
    if (node.callee.type === "Identifier") {
      const fns = calledFunctions(node.callee);
      return (
        fns.length > 0 &&
        fns.every((fn) => {
          if (seen.has(fn)) return false;
          seen.add(fn);
          try {
            const results = returned(fn);
            return results.length > 0 && results.every((r) => unordered(r, seen));
          } finally {
            seen.delete(fn);
          }
        })
      );
    }
    return false;
  }

  return {
    FunctionDeclaration(/** @type {any} */ node) {
      if (node.id) addFunction(node.id.name, node);
    },
    VariableDeclarator(/** @type {any} */ node) {
      if (node.id.type === "Identifier") addFunction(node.id.name, node.init);
    },
    Property(/** @type {any} */ node) {
      if (node.key.type === "Identifier" && !node.computed) addFunction(node.key.name, node.value);
    },
    CallExpression(/** @type {any} */ node) {
      const { callee } = node;
      if (
        callee.type !== "MemberExpression" ||
        callee.computed ||
        callee.property.type !== "Identifier" ||
        !COMPARERS.has(callee.property.name)
      )
        return;
      const subject = callee.object;
      const isExpect =
        subject.type === "CallExpression" &&
        ((subject.callee.type === "Identifier" && subject.callee.name === "expect") ||
          (subject.callee.type === "MemberExpression" &&
            subject.callee.object.type === "Identifier" &&
            subject.callee.object.name === "expect" &&
            subject.callee.property.type === "Identifier" &&
            subject.callee.property.name === "soft"));
      if (!isExpect || subject.arguments.length === 0 || node.arguments.length === 0) return;
      comparisons.push({ node, actual: subject.arguments[0], expected: node.arguments[0] });
    },
    "Program:exit"() {
      for (const { node, actual, expected } of comparisons) {
        if (!unordered(actual, new Set())) continue;
        const want = unwrap(expected);
        const many = want?.type === "ArrayExpression" && want.elements.length >= 2;
        if (!many && !unordered(expected, new Set())) continue;
        context.report({ node, messageId: "test" });
      }
    },
  };
}

/**
 * A SQL string with its comments (`-- …` to the line's end, and block comments) blanked, the same
 * length; a `--` or `/*` inside a quoted string is the string's own text and stays.
 */
function withoutComments(/** @type {string} */ sql) {
  let out = "";
  /** @type {string | null} */
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      if (ch === quote) quote = null;
      out += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === "-" && sql[i + 1] === "-") {
      const newline = sql.indexOf("\n", i);
      const end = newline < 0 ? sql.length : newline;
      out += " ".repeat(end - i);
      i = end - 1;
    } else if (ch === "/" && sql[i + 1] === "*") {
      const close = sql.indexOf("*/", i + 2);
      const end = close < 0 ? sql.length : close + 2;
      out += sql.slice(i, end).replace(/[^\n]/g, " ");
      i = end - 1;
    } else out += ch;
  }
  return out;
}

/**
 * A SQL string's text with what's inside parentheses and quotes blanked, the same length: what's
 * left is the statement's own clauses.
 */
function topLevel(/** @type {string} */ sql) {
  let depth = 0;
  /** @type {string | null} */
  let quote = null;
  let out = "";
  for (const ch of sql) {
    if (quote) {
      if (ch === quote) quote = null;
      out += " ";
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += " ";
    } else if (ch === "(") {
      depth++;
      out += depth === 1 ? "(" : " ";
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
      out += depth === 0 ? ")" : " ";
    } else out += depth > 0 ? " " : ch;
  }
  return out;
}

/**
 * A SQL string with each parenthesized subquery (`(SELECT …)`, `(WITH …)`) and each quoted string
 * blanked, the same length: what's left of an item is its own expression, function calls included.
 */
function withoutSubqueries(/** @type {string} */ sql) {
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      const close = sql.indexOf(ch, i + 1);
      const end = close < 0 ? sql.length - 1 : close;
      out += " ".repeat(end - i + 1);
      i = end;
    } else if (ch === "(" && /^\s*(SELECT|WITH)\b/i.test(sql.slice(i + 1))) {
      let depth = 0;
      let j = i;
      /** @type {string | null} */
      let quote = null;
      for (; j < sql.length; j++) {
        const c = sql[j];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === "'" || c === '"') quote = c;
        else if (c === "(") depth++;
        else if (c === ")" && --depth === 0) break;
      }
      const end = Math.min(j, sql.length - 1);
      out += " ".repeat(end - i + 1);
      i = end;
    } else out += ch;
  }
  return out;
}

/**
 * Whether a statement's top-level SELECTs pick only aggregates (`COUNT(*)`, `MAX(x)`, …) of their
 * own: an aggregate inside a subquery in the select list doesn't count.
 */
function aggregatesOnly(/** @type {string} */ sql, /** @type {string} */ top) {
  const own = withoutSubqueries(sql);
  const select = /\bSELECT\b/gi;
  let match;
  let any = false;
  while ((match = select.exec(top))) {
    const start = match.index + match[0].length;
    const from = top.slice(start).search(/\bFROM\b/i);
    const end = from < 0 ? top.length : start + from;
    // The select list's items, split on top-level commas.
    let itemStart = start;
    for (let i = start; i <= end; i++) {
      if (i < end && top[i] !== ",") continue;
      const item = own.slice(itemStart, i).replace(/^\s*DISTINCT\b/i, "");
      if (!AGGREGATE.test(item) || /\bOVER\b/i.test(item)) return false;
      itemStart = i + 1;
    }
    any = true;
  }
  return any;
}

/**
 * Whether a plain SELECT (no CTE) picks one row at most by its id: one table in FROM (no JOIN,
 * comma or subquery), no OR or set operator, and a top-level WHERE conjunct `id = ?` or
 * `<table>.id = ?`.
 */
function oneRowById(/** @type {string} */ top) {
  if (!/^SELECT\b/i.test(top)) return false;
  if (/\b(JOIN|OR|UNION|INTERSECT|EXCEPT)\b/i.test(top)) return false;
  const from = top.search(/\bFROM\b/i);
  const where = top.search(/\bWHERE\b/i);
  if (from < 0 || where < from || /[,(]/.test(top.slice(from, where))) return false;
  const rest = top.slice(where + "WHERE".length);
  const end = rest.search(/\b(GROUP\s+BY|HAVING|WINDOW|LIMIT)\b/i);
  const clause = end < 0 ? rest : rest.slice(0, end);
  return /(?:^|\bAND)\s+(\w+\.)?id\s*=\s*\?(?=\s*(\bAND\b|$))/i.test(clause);
}

/** Whether a SQL string is a list read with no order of its own. */
export function unorderedSql(/** @type {string} */ sql) {
  // A string that opens with a parenthesis is a subquery, read in its outer query's order.
  const text = withoutComments(sql).trimStart();
  const isWith = /^WITH\s+(RECURSIVE\s+)?\w+(\s*\([^)]*\))?\s+AS\s*\(/i.test(text);
  if (!isWith && !/^SELECT\b/i.test(text)) return false;
  const top = topLevel(text);
  if (/\bORDER\s+BY\b/i.test(top)) return false;
  if (/\bLIMIT\s+1\b(?!\s*,)/i.test(top)) return false;
  // The main statement, after any CTEs (their bodies are inside parentheses).
  const main = top.search(/\bSELECT\b/i);
  if (main < 0) return false;
  if (!/\bFROM\b/i.test(top.slice(main))) return false;
  if (!/\bGROUP\s+BY\b/i.test(top) && aggregatesOnly(text.slice(main), top.slice(main))) return false;
  if (oneRowById(top)) return false;
  return true;
}

/** A string or template literal's text, each `${…}` a placeholder; null for anything else. */
function stringText(/** @type {any} */ node) {
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral")
    return node.quasis.map((/** @type {any} */ q) => q.value.cooked ?? "").join("?");
  return null;
}

/** The device queries' half: SQL strings and Drizzle select chains with no order. */
function createDevice(/** @type {RuleContext} */ context) {
  const { sourceCode } = context;

  /** Whether a node is the SQL argument of a one-row reader's call (`get`, `getOptional`). */
  const oneRowArgument = (/** @type {any} */ node) => {
    const call = node.parent;
    return (
      call?.type === "CallExpression" &&
      call.arguments[0] === node &&
      call.callee.type === "MemberExpression" &&
      !call.callee.computed &&
      call.callee.property.type === "Identifier" &&
      ONE_ROW_READERS.has(call.callee.property.name)
    );
  };

  /** Whether a string is read only by one-row readers: directly, or as a `const` only they read. */
  function readAsOneRow(/** @type {any} */ node) {
    if (oneRowArgument(node)) return true;
    const declarator = node.parent;
    if (declarator?.type !== "VariableDeclarator" || declarator.init !== node) return false;
    if (declarator.parent.kind !== "const" || declarator.id.type !== "Identifier") return false;
    const [variable] = sourceCode.getDeclaredVariables(declarator);
    const reads = variable?.references.filter((r) => r.isRead()) ?? [];
    return reads.length > 0 && reads.every((r) => oneRowArgument(r.identifier));
  }

  /** Whether a chain sits inside another query's call (a subquery), within the same function. */
  function insideQuery(/** @type {any} */ node) {
    for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
      if (/Function/.test(parent.type)) return false;
      if (parent.type === "CallExpression" && parent.arguments.includes(child)) {
        const { callee } = parent;
        if (callee.type === "Identifier" && SUBQUERY_CALLS.has(callee.name)) return true;
        if (callee.type === "MemberExpression" && chainLinks(parent).length > 0) {
          const links = chainLinks(parent);
          if (links.some((l) => l.name === "select" || l.name === "selectDistinct")) return true;
        }
      }
    }
    return false;
  }

  const checkString = (/** @type {any} */ node) => {
    const text = stringText(node);
    if (text === null || !unorderedSql(text) || readAsOneRow(node)) return;
    context.report({ node, messageId: "sql" });
  };

  return {
    Literal: checkString,
    TemplateLiteral(/** @type {any} */ node) {
      if (node.parent?.type !== "TaggedTemplateExpression") checkString(node);
    },
    CallExpression(/** @type {any} */ node) {
      // Only a chain's end: a call that isn't itself the object of a further link.
      const { parent } = node;
      if (parent?.type === "MemberExpression" && parent.object === node) return;
      const links = chainLinks(node);
      if (!isUnorderedSelect(links)) return;
      if (links.some((l) => l.name === "get" || SUBQUERY_LINKS.has(l.name))) return;
      if (links.some((l) => l.name === "limit" && isLimitOne(l.call))) return;
      if (insideQuery(node)) return;
      context.report({ node, messageId: "select" });
    },
  };
}

/** @type {RuleModule} */
export const orderedReads = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A read compared or shown in order says its order: ORDER BY or `.orderBy`, in tests and device queries.",
    },
    schema: [],
    messages: {
      test: "This read has no `orderBy`, so its rows can come back in any order, yet it's compared with an ordered list. Add `.orderBy(…)` to the read (a unique last key, such as the id), or compare without order (`expect.arrayContaining`, a sorted copy). A real exception: `// eslint-disable-next-line caretook/ordered-reads -- <reason>`.",
      sql: "This device query lists rows with no ORDER BY, so they can come back in any order. Add an ORDER BY ending in a unique key (such as the id), or `LIMIT 1` for one row. A real exception: `// eslint-disable-next-line caretook/ordered-reads -- <reason>`.",
      select:
        "This Drizzle select has no `.orderBy`, so its rows can come back in any order. Add `.orderBy(…)` ending in a unique key (such as the id), or `.limit(1)` for one row. A real exception: `// eslint-disable-next-line caretook/ordered-reads -- <reason>`.",
    },
  },
  create(context) {
    if (isTestFile(context.filename)) return createTests(context);
    if (isDeviceFile(context.filename)) return createDevice(context);
    return {};
  },
};
