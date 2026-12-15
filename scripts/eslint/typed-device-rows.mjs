// @ts-check
// `typed-device-rows`: a raw read of the device database types its rows from the device schema.
// On calls of the device's readers (useLiveQuery, readRows, watchLiveQuery, useLiveRows,
// useRememberedQuery, and PowerSync's getAll, getOptional, get and watch), the row type (the
// written type argument, else the one the call resolves to, as from
// `useLiveQuery(sql, params, [] as Row[])`, or its result's `.rows` (useLiveRows) or `.value`
// (useRememberedQuery)) must be built from `DeviceRow`
// (apps/web/app/lib/sync/schema.ts), adjusted by `Filled` or `Loose` (over a built row), or be `Computed<{ … }>`
// (lib/sync/deviceRow.ts): through aliases (a generic one's type parameters judged as their
// arguments), imports, `Pick` and `Omit`, indexed access (`Rows["current"]`) and `typeof row`
// (judged as the type they resolve to); an inferred row as written on its initial value's `as X[]`
// or declared `X[]` (so an inferred `Computed<{ … }>`, whose alias TypeScript erases, passes); in
// `&` beside object literals (aliased and computed columns); in `|` with other built rows. A hand-written interface
// or object type, `any` or `unknown` drifts from the schema unseen. A type parameter passes (its
// caller is checked), and so does a type from outside the app (a package's, or one it can't
// resolve). Raw SQL itself stays allowed.
// Type-aware: getAll and the rest count only on a PowerSync, SyncDb or SqlRunner receiver, never
// `Map.get` or `FormData.getAll`. Held to per-file ceilings (ceiling.mjs). Tests:
// typedDeviceRows.test.mjs.

import ts from "typescript";

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */
/**
 * How a type is built: from the schema, an object literal, typed by hand, null or undefined
 * (beside a row), or unknown (from outside the app).
 * @typedef {"built" | "literal" | "hand" | "neutral" | "unknown"} Kind
 */

/** Readers called by name, whose row type is their one type parameter. */
const NAMED_READERS = new Set([
  "useLiveQuery",
  "readRows",
  "watchLiveQuery",
  "useLiveRows",
  "useRememberedQuery",
]);
/** PowerSync's reads, on a device receiver. */
const METHOD_READERS = new Set(["getAll", "getOptional", "get", "watch"]);
/** Readers whose row type, unwritten, is read off their result: a list of rows, or one. */
const LIST_READERS = new Set(["useLiveQuery", "readRows", "getAll"]);
const ROW_READERS = new Set(["get", "getOptional"]);
/** Readers whose result holds the list of rows in a field: `{ rows }` and `{ value }`. */
const FIELD_READERS = new Map([
  ["useLiveRows", "rows"],
  ["useRememberedQuery", "value"],
]);
/**
 * Types whose reads count: PowerSync's database, transactions and lock contexts, SyncDb, and the
 * search index's `SqlRunner` (either of the first two, narrowed).
 */
const DEVICE_TYPES = new Set([
  "AbstractPowerSyncDatabase",
  "PowerSyncDatabase",
  "DBGetUtils",
  "LockContext",
  "Transaction",
  "DBAdapter",
  "SyncDb",
  "SqlRunner",
]);

/** The types a row is built with, by the end of the path of the module declaring them. */
const ROW_TYPES = new Map([
  ["DeviceRow", "/sync/schema.ts"],
  ["Filled", "/sync/deviceRow.ts"],
  ["Loose", "/sync/deviceRow.ts"],
  ["Computed", "/sync/deviceRow.ts"],
]);

/** `Filled` and `Loose` adjust the row in their first type argument: built only when it is. */
const ADJUSTERS = new Set(["Filled", "Loose"]);

/** TypeScript's own `Pick` and `Omit`: a row's columns picked or left out are still its own. */
const NARROWERS = new Set(["Pick", "Omit"]);

/**
 * Whether a call's method is a device read: declared by PowerSync or a type above, or called on
 * a receiver of one of those types.
 * @param {ts.TypeChecker} checker
 * @param {ts.PropertyAccessExpression} callee
 */
function onDeviceReceiver(checker, callee) {
  const method = checker.getSymbolAtLocation(callee.name);
  for (const decl of method?.declarations ?? []) {
    if (decl.getSourceFile().fileName.includes("/@powersync/")) return true;
    // A class or interface, or an alias of an object type, declaring the method.
    const parent = /** @type {any} */ (decl.parent);
    const owner = parent && ts.isTypeLiteralNode(parent) ? parent.parent : parent;
    if (owner?.name && ts.isIdentifier(owner.name) && DEVICE_TYPES.has(owner.name.text)) return true;
  }
  const receiver = checker.getTypeAtLocation(callee.expression);
  const name = (receiver.aliasSymbol ?? receiver.getSymbol())?.getName();
  return name !== undefined && DEVICE_TYPES.has(name);
}

/** A row's parts joined by `&`: built when any is; else typed by hand when any part is a type. */
const intersect = (/** @type {Kind[]} */ kinds) => {
  if (kinds.includes("built")) return "built";
  if (kinds.includes("hand") || kinds.includes("literal")) return "hand";
  return kinds.includes("unknown") ? "unknown" : "neutral";
};

/** A row's choices joined by `|`: built when every one is (null and undefined aside). */
const unite = (/** @type {Kind[]} */ kinds) => {
  const real = kinds.filter((k) => k !== "neutral");
  if (real.some((k) => k === "hand" || k === "literal")) return "hand";
  if (real.length === 0) return "neutral";
  return real.every((k) => k === "built") ? "built" : "unknown";
};

/** The judge of one call: its checker and program, and the aliases on the current path (no loops). */
class Judge {
  /** @param {ts.Program} program */
  constructor(program) {
    this.program = program;
    this.checker = program.getTypeChecker();
    /** @type {Set<ts.Node>} */
    this.seen = new Set();
    /**
     * The type parameters of the aliases on the path, each judged as its argument.
     * @type {Map<ts.Symbol, () => Kind>}
     */
    this.bound = new Map();
  }

  /**
   * A judgement run with the given aliases on the path and type parameters filled, as where it
   * was written.
   * @param {{ seen: Set<ts.Node>, bound: Map<ts.Symbol, () => Kind> }} scope
   * @param {() => Kind} judge
   * @returns {() => Kind}
   */
  within(scope, judge) {
    return () => {
      const { seen, bound } = this;
      this.seen = scope.seen;
      this.bound = scope.bound;
      try {
        return judge();
      } finally {
        this.seen = seen;
        this.bound = bound;
      }
    };
  }

  /** Whether a declaration is the app's own (not a package's, nor TypeScript's). */
  ownDeclaration(/** @type {ts.Declaration} */ decl) {
    const file = decl.getSourceFile();
    return (
      !this.program.isSourceFileFromExternalLibrary(file) &&
      !this.program.isSourceFileDefaultLibrary(file) &&
      !/\/(node_modules|packages)\//.test(file.fileName)
    );
  }

  /**
   * A named type, with its type arguments (written or resolved): the first for `Pick`, `Omit`,
   * `Filled` and `Loose`, each for the type parameter it fills in an alias of the app's.
   * @param {ts.Symbol | undefined} symbol
   * @param {(() => Kind)[]} args
   * @returns {Kind}
   */
  symbol(symbol, args) {
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = this.checker.getAliasedSymbol(symbol);
    if (!symbol) return "unknown";
    // A type parameter filled on the path takes its argument's verdict; else its caller is checked.
    if (symbol.flags & ts.SymbolFlags.TypeParameter) return this.bound.get(symbol)?.() ?? "built";
    const firstArgument = args[0] ?? (() => "unknown");
    const decls = symbol.declarations ?? [];
    const home = ROW_TYPES.get(symbol.getName());
    if (home && decls.some((d) => d.getSourceFile().fileName.endsWith(home)))
      return ADJUSTERS.has(symbol.getName()) ? firstArgument() : "built";
    const own = decls.filter((d) => this.ownDeclaration(d));
    if (own.length === 0) return NARROWERS.has(symbol.getName()) ? firstArgument() : "unknown";
    const alias = own.find(ts.isTypeAliasDeclaration);
    if (alias) {
      // Only the aliases on the path so far: a sibling branch may reach the same one again.
      if (this.seen.has(alias)) return "unknown";
      // Its type parameters, each judged as its argument where the argument is written (its
      // default inside the alias), so `Id<Id<HandRow>>` judges the inner `Id` afresh.
      const outer = { seen: new Set(this.seen), bound: new Map(this.bound) };
      const inner = { seen: new Set(this.seen).add(alias), bound: new Map(this.bound) };
      for (const [i, param] of (alias.typeParameters ?? []).entries()) {
        const paramSymbol = this.checker.getSymbolAtLocation(param.name);
        const fallback = param.default;
        const arg = args[i]
          ? this.within(outer, args[i])
          : fallback
            ? this.within(inner, () => this.node(fallback))
            : undefined;
        if (paramSymbol && arg) inner.bound.set(paramSymbol, arg);
      }
      return this.within(inner, () => this.node(alias.type))();
    }
    return own.some((d) => ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) ? "hand" : "unknown";
  }

  /**
   * A type as written.
   * @param {ts.TypeNode} node
   * @returns {Kind}
   */
  node(node) {
    if (ts.isParenthesizedTypeNode(node)) return this.node(node.type);
    if (ts.isIntersectionTypeNode(node)) return intersect(node.types.map((t) => this.node(t)));
    if (ts.isUnionTypeNode(node)) return unite(node.types.map((t) => this.node(t)));
    if (ts.isTypeLiteralNode(node)) return "literal";
    if (node.kind === ts.SyntaxKind.AnyKeyword || node.kind === ts.SyntaxKind.UnknownKeyword) return "hand";
    if (node.kind === ts.SyntaxKind.UndefinedKeyword) return "neutral";
    if (ts.isLiteralTypeNode(node) && node.literal.kind === ts.SyntaxKind.NullKeyword) return "neutral";
    if (ts.isTypeReferenceNode(node)) {
      return this.symbol(
        this.checker.getSymbolAtLocation(node.typeName),
        (node.typeArguments ?? []).map((arg) => () => this.node(arg)),
      );
    }
    // `Rows["current"]` and `typeof row`: the type they resolve to.
    if (ts.isIndexedAccessTypeNode(node) || ts.isTypeQueryNode(node))
      return this.type(this.checker.getTypeFromTypeNode(node));
    return "unknown";
  }

  /**
   * A type as resolved, when none is written: through its alias when it has one, else its parts.
   * @param {ts.Type} type
   * @returns {Kind}
   */
  type(type) {
    if (type.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) return "neutral";
    if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return "hand";
    if (type.flags & ts.TypeFlags.TypeParameter) return this.symbol(type.getSymbol(), []);
    if (type.aliasSymbol) {
      const kind = this.symbol(
        type.aliasSymbol,
        (type.aliasTypeArguments ?? []).map((arg) => () => this.type(arg)),
      );
      if (kind !== "unknown") return kind;
    }
    if (type.isIntersection()) return intersect(type.types.map((t) => this.type(t)));
    if (type.isUnion()) return unite(type.types.map((t) => this.type(t)));
    const symbol = type.getSymbol();
    const decl = symbol?.declarations?.[0];
    // An object type written out, or a value's object literal (as `typeof row` reaches it).
    if (decl && (ts.isTypeLiteralNode(decl) || ts.isObjectLiteralExpression(decl)))
      return this.ownDeclaration(decl) ? "literal" : "unknown";
    return this.symbol(symbol, []);
  }
}

/**
 * The row type a reader's call resolves to when none is written: its result (or the result's
 * field holding the rows), awaited, without null, and for a list reader the list's element.
 * @param {ts.TypeChecker} checker
 * @param {ts.CallExpression} call
 * @param {string} reader
 */
function resolvedRowType(checker, call, reader) {
  let type = checker.getTypeAtLocation(call);
  type = checker.getAwaitedType(type) ?? type;
  const field = FIELD_READERS.get(reader);
  const holder = field ? type.getProperty(field) : undefined;
  if (holder) type = checker.getTypeOfSymbolAtLocation(holder, call);
  // Only a union drops its null: unknown without null would be `{}`.
  if (type.isUnion()) type = checker.getNonNullableType(type);
  if ((LIST_READERS.has(reader) || holder) && checker.isArrayType(type)) {
    type = checker.getTypeArguments(/** @type {ts.TypeReference} */ (type))[0] ?? type;
  }
  return type;
}

/**
 * The type written for the rows where a call's row type was inferred from an argument (an initial
 * value's `as X[]`, or its variable's declared `X[]`): the written element type that resolves to
 * the row type itself. TypeScript erases an identity alias such as `Computed<{ … }>`, so the
 * resolved type alone reads as an object literal.
 * @param {ts.TypeChecker} checker
 * @param {ts.CallExpression} call
 * @param {ts.Type} row
 * @returns {ts.TypeNode | undefined}
 */
function writtenRowType(checker, call, row) {
  for (let arg of call.arguments) {
    while (ts.isParenthesizedExpression(arg)) arg = arg.expression;
    /** @type {ts.TypeNode | undefined} */
    let written;
    if (ts.isAsExpression(arg) || ts.isTypeAssertionExpression(arg)) written = arg.type;
    else if (ts.isIdentifier(arg)) {
      const decl = checker.getSymbolAtLocation(arg)?.valueDeclaration;
      if (decl && (ts.isVariableDeclaration(decl) || ts.isParameter(decl))) written = decl.type;
    }
    while (written && ts.isParenthesizedTypeNode(written)) written = written.type;
    if (!written) continue;
    /** @type {ts.TypeNode | undefined} */
    let element;
    if (ts.isArrayTypeNode(written)) element = written.elementType;
    else if (
      ts.isTypeReferenceNode(written) &&
      ts.isIdentifier(written.typeName) &&
      (written.typeName.text === "Array" || written.typeName.text === "ReadonlyArray")
    )
      element = written.typeArguments?.[0];
    if (element && checker.getTypeFromTypeNode(element) === row) return element;
  }
  return undefined;
}

/** @type {RuleModule} */
export const typedDeviceRows = {
  meta: {
    type: "problem",
    docs: {
      description:
        "A raw device read's row type is built from DeviceRow (apps/web/app/lib/sync/schema.ts), not typed by hand.",
    },
    schema: [],
    messages: {
      handWritten:
        '{{ reader }}\'s row type `{{ rowType }}` is typed by hand, so it can drift from the device schema unseen. Build it from the table: `DeviceRow<typeof table, "column" | …>` (lib/sync/schema.ts), with `Filled`, `Loose` or `Computed<{ … }>` (lib/sync/deviceRow.ts) and `& { … }` for aliased and computed columns. A real exception: `// eslint-disable-next-line caretook/typed-device-rows -- <reason>`.',
    },
  },
  create(context) {
    const services = /** @type {any} */ (context.sourceCode.parserServices);
    /** @type {ts.Program | undefined} */
    const program = services?.program;
    if (!program) return {};
    const checker = program.getTypeChecker();
    /** @type {Map<any, ts.Node>} */
    const toTs = services.esTreeNodeToTSNodeMap;
    return {
      CallExpression(node) {
        const { callee } = node;
        let reader;
        if (callee.type === "Identifier" && NAMED_READERS.has(callee.name)) reader = callee.name;
        else if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.property.type === "Identifier" &&
          (NAMED_READERS.has(callee.property.name) || METHOD_READERS.has(callee.property.name))
        )
          reader = callee.property.name;
        if (!reader) return;
        const call = /** @type {ts.CallExpression} */ (toTs.get(node));
        if (METHOD_READERS.has(reader)) {
          if (!ts.isPropertyAccessExpression(call.expression)) return;
          if (!onDeviceReceiver(checker, call.expression)) return;
        }
        const written = call.typeArguments?.[0];
        // Unwritten, a row type is read only off a result that holds rows (not watch's).
        if (!written && !LIST_READERS.has(reader) && !ROW_READERS.has(reader) && !FIELD_READERS.has(reader))
          return;
        const judge = new Judge(program);
        const resolved = written ? null : resolvedRowType(checker, call, reader);
        let kind = written ? judge.node(written) : judge.type(/** @type {ts.Type} */ (resolved));
        // An inferred row that reads as typed by hand: judged as written on the initial value.
        const recovered =
          resolved && (kind === "hand" || kind === "literal")
            ? writtenRowType(checker, call, resolved)
            : undefined;
        if (recovered) kind = new Judge(program).node(recovered);
        if (kind !== "hand" && kind !== "literal") return;
        const rowType = written ? written.getText() : checker.typeToString(/** @type {ts.Type} */ (resolved));
        context.report({
          node,
          messageId: "handWritten",
          data: { reader, rowType: rowType.length > 80 ? `${rowType.slice(0, 77)}...` : rowType },
        });
      },
    };
  },
};
