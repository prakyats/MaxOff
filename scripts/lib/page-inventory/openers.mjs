// Page inventory: which buttons only change what is on the screen, proved from a build's own source,
// so nothing that saves, deletes, sends or uploads is ever pressed. A handler is proved when every
// call it can reach is one that stays in the browser: a screen-state setter (`useState`'s second
// name), a plain JavaScript or page method, an address change, a read (`fetch` with no method), or a
// function of ours of which the same is true, followed across files. A server action, a request with
// a method, a form submit, a prop some place hands down unproved, or anything unknown is not
// proved: that button is left alone and listed as "not opened".
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import ts from "typescript";

/** Where a name has data in it: `Edit ${name}` is "Edit ¤". An "…" is the page's own. */
const HOLE = "¤";

/** @typedef {{ words: string, proved: boolean, why?: string }} NamedOpener `why`: the first call that could not be proved */
/**
 * @typedef {{ slots: Set<string>, inside: Set<string>, names: NamedOpener[] }} Openers `inside`: parts
 *   whose buttons named by data ("Lamp reel two") are all proved
 */

/**
 * Methods that stay in the browser: JavaScript's own, the page's, the router's and the table's, and
 * `ahead` (core/ui/lazy/tap-part.tsx), which only fetches a window's code before the tap.
 */
const METHODS = new Set(
  (
    "map filter find findIndex findLast some every includes indexOf lastIndexOf slice splice push pop shift unshift concat join sort toSorted reverse " +
    "reduce forEach flatMap flat fill at has get set add delete clear entries keys values from of isArray assign freeze fromEntries " +
    "toString toISOString toFixed trim split replace replaceAll startsWith endsWith toLowerCase toUpperCase padStart padEnd charAt match test exec localeCompare " +
    "min max round floor ceil abs now getTime parse stringify then catch finally all resolve " +
    "focus blur select setSelectionRange scrollIntoView scrollTo scrollBy preventDefault stopPropagation stopImmediatePropagation closest querySelector querySelectorAll " +
    "contains matches getBoundingClientRect getAttribute setAttribute removeAttribute toggleAttribute toggle getElementById hasAttribute " +
    "addEventListener removeEventListener requestAnimationFrame cancelAnimationFrame setTimeout clearTimeout matchMedia getComputedStyle " +
    "getItem setItem removeItem back forward refresh prefetch replaceState pushState " +
    "previousPage nextPage setPageIndex setPageSize setSorting setGlobalFilter toggleSorting getToggleSortingHandler getColumn setFilterValue getFilterValue getState " +
    "abort bind call apply isInteger isFinite checkVisibility randomUUID ahead"
  ).split(" "),
);
/** Bare names of the browser and of React that stay in the browser. */
const GLOBALS = new Set(
  (
    "requestAnimationFrame cancelAnimationFrame setTimeout clearTimeout queueMicrotask String Number Boolean Array Object Set Map Date URL URLSearchParams " +
    "parseInt parseFloat isNaN structuredClone flushSync startTransition encodeURIComponent decodeURIComponent Error CustomEvent Event AbortController"
  ).split(" "),
);

/**
 * Our own helpers the proof takes on their word, each read by hand. A callback handed to one is still
 * checked.
 */
const TRUSTED = new Set([
  "closeOverlaysThen", // core/ui/overlay: closes the open layers, then runs its callback
  "whenOnPageEntry", // the same, once history is on the page's own entry
  "afterBackOut", // the same, once a closing layer's step back has landed
  "replaceViewAddress", // core/ui/navigation: writes the address bar only
  "getInBackground", // core/http: a GET
  "readOfflineTry", // attendance/domain: what the phone itself remembers
  "claimEditor", // core/ui/edit: which record is in edit mode, in memory
  "releaseEditor",
  "requestEdit",
]);
/**
 * Buttons read by hand: their handler has a branch the proof can't follow, but the press by this name
 * takes the one that opens something. File and what the press does beside each.
 */
const READ_BY_HAND = [
  "Edit task", // tasks/components/task-menu.tsx: pick() → setOpen
  "Change approver",
  "Cancel task",
  "Put on hold…",
  "Reopen task",
  "Resume…", // the same for a deadline that has passed (a plain "Resume" acts at once, never pressed)
  "Decide it yourself", // the same: pick() → setDialog
  "Add expense", // expenses/components/add-expense-button.tsx: opens the claim form
  "Select", // client-work/components/cycle-items.tsx: turns on choosing rows
  "Add a stage", // tasks/components/task-menu.tsx: pick() → setOpen
  "Uploads", // tasks/[id]/uploads-card.tsx: asks which way, before anything is picked
  "Add more", // the same with files there already; one way only is the device's own file window
];
/** Libraries whose functions only compute. */
const COMPUTES = /^(date-fns|date-fns-tz|clsx|tailwind-merge|react|react-dom)(\/|$)/;

function* sources(/** @type {string} */ dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name)) yield path;
  }
}

/** @returns {node is ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration} */
const isFunction = (/** @type {ts.Node | undefined} */ node) =>
  node !== undefined &&
  (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node));

const saysUseServer = (/** @type {ts.NodeArray<ts.Statement> | undefined} */ statements) => {
  const first = statements?.[0];
  return (
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use server"
  );
};

/**
 * @param {string} root a checkout
 * @returns {Openers}
 */
export function provedOpeners(root) {
  const src = join(root, "src");
  /** @type {Map<string, ts.SourceFile>} */
  const files = new Map();
  for (const path of sources(src)) {
    files.set(
      path,
      ts.createSourceFile(
        path,
        readFileSync(path, "utf8"),
        ts.ScriptTarget.Latest,
        true,
        path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      ),
    );
  }

  const fileFor = (/** @type {string} */ from, /** @type {string} */ specifier) => {
    const base = specifier.startsWith("@/")
      ? join(src, specifier.slice(2))
      : specifier.startsWith(".")
        ? resolve(dirname(from), specifier)
        : null;
    if (base === null) return null;
    for (const path of [
      `${base}.tsx`,
      `${base}.ts`,
      join(base, "index.ts"),
      join(base, "index.tsx"),
      base,
    ]) {
      const file = files.get(path);
      if (file) return file;
    }
    return null;
  };

  /** A file's own top-level name, through re-exports. @returns {ts.Node | undefined} */
  const exported = (/** @type {ts.SourceFile} */ file, /** @type {string} */ name, depth = 0) => {
    if (depth > 6) return undefined;
    for (const statement of file.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement;
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.name.text === name)
            return declaration;
        }
      }
      if (
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier)
      ) {
        const target = fileFor(file.fileName, statement.moduleSpecifier.text);
        if (!target) continue;
        if (!statement.exportClause) {
          const found = exported(target, name, depth + 1);
          if (found) return found;
        } else if (ts.isNamedExports(statement.exportClause)) {
          for (const part of statement.exportClause.elements) {
            if (part.name.text === name)
              return exported(target, (part.propertyName ?? part.name).text, depth + 1);
          }
        }
      }
    }
    return undefined;
  };

  const tagOf = (/** @type {ts.JsxOpeningLikeElement} */ el) => el.tagName.getText();
  /** @param {ts.JsxOpeningLikeElement} el @returns {[string, ts.Expression | string][]} */
  const attributes = (el) =>
    el.attributes.properties.flatMap((property) => {
      if (!ts.isJsxAttribute(property)) return [];
      const value = property.initializer;
      if (!value) return [];
      if (ts.isStringLiteral(value)) return [[property.name.getText(), value.text]];
      if (ts.isJsxExpression(value) && value.expression)
        return [[property.name.getText(), value.expression]];
      return [];
    });

  /** Everything else handed to a component, by "Component.prop": `edit={{ label, onSelect }}`. */
  /** @type {Map<string, ts.Expression[]>} */
  const objects = new Map();
  /** The words handed to a component's label or name, by "Component.prop". */
  /** @type {Map<string, string[]>} */
  const texts = new Map();
  /** A file's own top-level name, as written. */
  const declarationText = (/** @type {ts.SourceFile} */ file, /** @type {string} */ name) => {
    for (const statement of file.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name)
        return statement.getText();
      if (ts.isVariableStatement(statement))
        for (const declaration of statement.declarationList.declarations)
          if (declaration.name.getText() === name) return declaration.getText();
    }
    return undefined;
  };
  /** Set below: a name's words, through a prop or a list (`wordsBehind`); nothing while props are read. */
  /** @type {{ words: (node: ts.Node, out: string[]) => void }} */
  const behind = { words: () => {} };
  const strings = (/** @type {ts.Node} */ node, /** @type {string[]} */ out) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text);
    else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
      strings(node.expression, out);
    else if (ts.isTemplateExpression(node)) {
      let made = [node.head.text];
      for (const span of node.templateSpans) {
        /** @type {string[]} */
        const words = [];
        strings(span.expression, words);
        behind.words(span.expression, words);
        const known = new Set(words);
        const options = known.size > 0 && known.size <= 6 ? [...known] : [HOLE];
        made = made
          .flatMap((start) => options.map((word) => `${start}${word}${span.literal.text}`))
          .slice(0, 24);
      }
      out.push(...made);
    } else if (ts.isConditionalExpression(node)) {
      strings(node.whenTrue, out);
      strings(node.whenFalse, out);
    }
  };
  /** Every handler handed to a component of ours, by "Component.prop". */
  /** @type {Map<string, ts.Expression[]>} */
  const handed = new Map();
  /** Components given props by a spread: what they were handed is not all in sight. */
  /** @type {ts.JsxOpeningLikeElement[]} */
  const elements = [];
  for (const file of files.values()) {
    if (!file.fileName.endsWith(".tsx")) continue;
    const visit = (/** @type {ts.Node} */ node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        elements.push(node);
        const tag = tagOf(node);
        for (const [name, value] of attributes(node)) {
          if (typeof value !== "string") {
            objects.set(`${tag}.${name}`, [...(objects.get(`${tag}.${name}`) ?? []), value]);
          }
          if (!/^(label|name|title|trigger|aria-label|tip|editLabel|addLabel)$/i.test(name))
            continue;
          /** @type {string[]} */
          const words = [];
          if (typeof value === "string") words.push(value);
          else strings(value, words);
          if (words.length === 0) words.push(HOLE); // data, somewhere it is used
          const key = `${tag}.${name}`;
          texts.set(key, [...(texts.get(key) ?? []), ...words]);
        }
        // <AfterPage load={loadMenu} props={{ onPick: pick }} />: the part it loads gets the handlers.
        if (tag === "AfterPage") {
          const given = new Map(attributes(node));
          const load = given.get("load");
          const props = given.get("props");
          const from =
            load === undefined || typeof load === "string"
              ? ""
              : (/import\([^)]*\)[\s\S]*?\.\s*([A-Z]\w+)/.exec(
                  ts.isIdentifier(load) ? (declarationText(file, load.text) ?? "") : load.getText(),
                )?.[1] ?? "");
          if (
            from &&
            props !== undefined &&
            typeof props !== "string" &&
            ts.isObjectLiteralExpression(props)
          ) {
            for (const property of props.properties) {
              const name = property.name?.getText() ?? "";
              const value = ts.isPropertyAssignment(property)
                ? property.initializer
                : ts.isShorthandPropertyAssignment(property)
                  ? property.name
                  : undefined;
              if (value === undefined || !/^on[A-Z]/.test(name)) continue;
              handed.set(`${from}.${name}`, [...(handed.get(`${from}.${name}`) ?? []), value]);
            }
          }
        }
        for (const [name, value] of attributes(node)) {
          if (
            typeof value === "string" ||
            !/^on[A-Z]|^set[A-Z]|^open[A-Z]?|^(go|start|show|close|edit)/.test(name)
          )
            continue;
          const key = `${tagOf(node)}.${name}`;
          const known = handed.get(key);
          if (known) known.push(value);
          else handed.set(key, [value]);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }

  /** What a name means where it is used: its declaration in the closest enclosing block. */
  const declarationOf = (/** @type {string} */ name, /** @type {ts.Node} */ from) => {
    for (let scope = /** @type {ts.Node | undefined} */ (from); scope; scope = scope.parent) {
      /** @type {ts.Node | undefined} */
      let found;
      const bound = (/** @type {ts.BindingName} */ pattern) => {
        if (ts.isIdentifier(pattern)) return;
        for (const part of pattern.elements) {
          if (!ts.isBindingElement(part)) continue;
          if (ts.isIdentifier(part.name)) {
            if (part.name.text === name) found = part;
          } else bound(part.name);
        }
      };
      const look = (/** @type {ts.Node} */ node) => {
        if (found) return;
        if (ts.isVariableDeclaration(node)) {
          if (ts.isIdentifier(node.name)) {
            if (node.name.text === name) found = node;
          } else bound(node.name);
          return;
        }
        if (ts.isFunctionDeclaration(node)) {
          if (node.name?.text === name) found = node;
          return;
        }
        if (ts.isImportDeclaration(node)) {
          const names = node.importClause?.namedBindings;
          if (names && ts.isNamedImports(names))
            for (const part of names.elements) if (part.name.text === name) found = part;
          return;
        }
        if (isFunction(node)) return;
        ts.forEachChild(node, look);
      };
      if (isFunction(scope)) {
        for (const parameter of scope.parameters) {
          if (ts.isIdentifier(parameter.name)) {
            if (parameter.name.text === name) return parameter;
          } else {
            bound(parameter.name);
            if (found) return found;
          }
        }
        if (scope.body) ts.forEachChild(scope.body, look);
      } else if (ts.isSourceFile(scope)) ts.forEachChild(scope, look);
      if (found) return found;
    }
    return undefined;
  };

  /** The component (or hook) a parameter belongs to. */
  const ownerName = (/** @type {ts.Node} */ parameter) => {
    let fn = /** @type {ts.Node | undefined} */ (parameter);
    while (fn && !isFunction(fn)) fn = fn.parent;
    if (!fn) return "";
    if (ts.isFunctionDeclaration(fn)) return fn.name?.text ?? "";
    let up = fn.parent;
    while (up && ts.isCallExpression(up)) up = up.parent; // memo(…), forwardRef(…)
    return up && ts.isVariableDeclaration(up) && ts.isIdentifier(up.name) ? up.name.text : "";
  };

  /** The component a piece of JSX is drawn by, through its `map` callbacks. */
  const componentAround = (/** @type {ts.Node} */ node) => {
    for (let up = /** @type {ts.Node | undefined} */ (node.parent); up; up = up.parent) {
      if (!isFunction(up)) continue;
      const name = ownerName(up);
      if (/^[A-Z]/.test(name)) return name;
    }
    return "";
  };

  /** @type {Map<ts.Node, boolean>} */
  const judged = new Map();
  /** @type {Set<ts.Node>} */
  const judging = new Set();
  let assumed = 0;

  /** Whether calling what this declaration holds stays in the browser. @returns {boolean} */
  const staysHere = (/** @type {ts.Node} */ declaration) => {
    const known = judged.get(declaration);
    if (known !== undefined) return known;
    if (judging.has(declaration)) {
      assumed += 1; // a loop adds nothing of its own; its other calls decide
      return true;
    }
    judging.add(declaration);
    const before = assumed;
    const answer = judge(declaration);
    judging.delete(declaration);
    if (!answer || assumed === before || judging.size === 0) judged.set(declaration, answer);
    return answer;
  };

  /** @returns {boolean} */
  const judge = (/** @type {ts.Node} */ declaration) => {
    if (ts.isImportSpecifier(declaration)) {
      const from = declaration.parent.parent.parent;
      if (!ts.isImportDeclaration(from) || !ts.isStringLiteral(from.moduleSpecifier)) return false;
      if (COMPUTES.test(from.moduleSpecifier.text)) return true;
      const file = fileFor(declaration.getSourceFile().fileName, from.moduleSpecifier.text);
      if (!file || saysUseServer(file.statements)) return false;
      const target = exported(file, (declaration.propertyName ?? declaration.name).text);
      if (!target || saysUseServer(target.getSourceFile().statements)) return false;
      return staysHere(target);
    }
    if (ts.isFunctionDeclaration(declaration)) return functionStays(declaration);
    if (ts.isVariableDeclaration(declaration))
      return declaration.initializer !== undefined && valueStays(declaration.initializer);
    if (ts.isParameter(declaration))
      return handedStays(ownerName(declaration), declaration.name.getText());
    if (ts.isBindingElement(declaration)) {
      const pattern = declaration.parent;
      let owner = /** @type {ts.Node} */ (pattern.parent);
      if (ts.isParameter(owner) && ts.isObjectBindingPattern(pattern)) {
        return handedStays(
          ownerName(owner),
          (declaration.propertyName ?? declaration.name).getText(),
        );
      }
      if (!ts.isVariableDeclaration(owner) || !owner.initializer) return false;
      const from = owner.initializer;
      if (!ts.isCallExpression(from)) return false;
      const hook = from.expression.getText().replace(/^React\./, "");
      if (ts.isArrayBindingPattern(pattern)) {
        const place = pattern.elements.indexOf(declaration);
        if (/^use(State|Reducer|Optimistic|Transition)$/.test(hook)) return place === 1;
        return hookGives(from, place);
      }
      return hookGives(from, (declaration.propertyName ?? declaration.name).getText());
    }
    return false;
  };

  /** @type {Map<string, ts.Expression>} */
  const contexts = new Map();
  for (const el of elements) {
    const value = attributes(el).find(([name]) => name === "value")?.[1];
    if (value !== undefined && typeof value !== "string")
      contexts.set(tagOf(el).replace(/\.Provider$/, ""), value);
  }
  /** The object behind a value: through names, `useMemo`, `useContext` and its provider. @returns {ts.Expression} */
  const held = (/** @type {ts.Expression} */ value, depth = 0) => {
    let plain = value;
    while (
      ts.isAsExpression(plain) ||
      ts.isParenthesizedExpression(plain) ||
      ts.isSatisfiesExpression(plain) ||
      ts.isNonNullExpression(plain)
    )
      plain = plain.expression;
    if (depth > 6) return plain;
    if (ts.isIdentifier(plain)) {
      const declaration = declarationOf(plain.text, plain);
      if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer)
        return held(declaration.initializer, depth + 1);
      return plain;
    }
    if (ts.isCallExpression(plain)) {
      const callee = plain.expression.getText().replace(/^React\./, "");
      const first = plain.arguments[0];
      if (callee === "useMemo" && isFunction(first) && first.body) {
        if (!ts.isBlock(first.body)) return held(first.body, depth + 1);
        const back = first.body.statements.find(ts.isReturnStatement);
        if (back?.expression) return held(back.expression, depth + 1);
      }
      if ((callee === "useContext" || callee === "use") && first && ts.isIdentifier(first)) {
        const given = contexts.get(first.text);
        if (given) return held(given, depth + 1);
      }
    }
    return plain;
  };

  /** What one of our own hooks hands back under a name or a place. @returns {boolean} */
  const hookGives = (
    /** @type {ts.CallExpression} */ call,
    /** @type {string | number} */ part,
  ) => {
    if (!ts.isIdentifier(call.expression)) return false;
    let declaration = declarationOf(call.expression.text, call);
    if (declaration && ts.isImportSpecifier(declaration)) {
      const from = declaration.parent.parent.parent;
      if (!ts.isImportDeclaration(from) || !ts.isStringLiteral(from.moduleSpecifier)) return false;
      const file = fileFor(declaration.getSourceFile().fileName, from.moduleSpecifier.text);
      declaration = file
        ? exported(file, (declaration.propertyName ?? declaration.name).text)
        : undefined;
    }
    const fn =
      declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer : declaration;
    if (!isFunction(fn) || !fn.body) return false;
    /** @type {ts.Expression[]} */
    const given = [];
    const look = (/** @type {ts.Node} */ node) => {
      if (ts.isReturnStatement(node) && node.expression) given.push(node.expression);
      else if (!isFunction(node)) ts.forEachChild(node, look);
    };
    if (ts.isBlock(fn.body)) ts.forEachChild(fn.body, look);
    else given.push(fn.body);
    const parts = given.map((value) => {
      const plain = held(value);
      if (typeof part === "number")
        return ts.isArrayLiteralExpression(plain) ? plain.elements[part] : undefined;
      if (!ts.isObjectLiteralExpression(plain)) return undefined;
      for (const property of plain.properties) {
        if (property.name?.getText() !== part) continue;
        if (ts.isPropertyAssignment(property)) return property.initializer;
        if (ts.isShorthandPropertyAssignment(property)) return property.name;
      }
      return undefined;
    });
    return parts.length > 0 && parts.every((value) => value !== undefined && valueStays(value));
  };

  /** Every place that hands a component this handler hands down one that stays. @returns {boolean} */
  const handedStays = (/** @type {string} */ component, /** @type {string} */ prop) => {
    // A helper's own callback (`leave(() => setOpen(true))`): judged where it is handed over.
    if (!/^[A-Z]/.test(component)) return true;
    const uses = handed.get(`${component}.${prop}`) ?? [];
    return uses.length > 0 && uses.every(valueStays);
  };

  /** @returns {boolean} */
  const functionStays = (/** @type {ts.FunctionLikeDeclaration} */ fn) => {
    if (!fn.body) return false;
    if (ts.isBlock(fn.body) && saysUseServer(fn.body.statements)) return false;
    return callsStay(fn.body);
  };

  /** A handler as it stands: an arrow, a name, a choice of two, or nothing. @returns {boolean} */
  const valueStays = (/** @type {ts.Expression} */ value) => {
    if (isFunction(value)) return functionStays(value);
    if (
      ts.isParenthesizedExpression(value) ||
      ts.isAsExpression(value) ||
      ts.isNonNullExpression(value)
    )
      return valueStays(value.expression);
    if (ts.isConditionalExpression(value))
      return (
        callsStay(value.condition) && valueStays(value.whenTrue) && valueStays(value.whenFalse)
      );
    if (ts.isBinaryExpression(value))
      return (
        valueStays(value.right) &&
        (value.left.kind === ts.SyntaxKind.NullKeyword ||
          valueStays(value.left) ||
          !ts.isIdentifier(value.left))
      );
    if (value.kind === ts.SyntaxKind.NullKeyword) return true;
    if (ts.isPropertyAccessExpression(value) && ts.isIdentifier(value.expression)) {
      const held = declarationOf(value.expression.text, value);
      if (!held || !ts.isBindingElement(held) || !ts.isParameter(held.parent.parent)) return false;
      const uses =
        objects.get(`${ownerName(held)}.${(held.propertyName ?? held.name).getText()}`) ?? [];
      return uses.length > 0 && uses.every((use) => partStays(use, value.name.text));
    }
    if (ts.isIdentifier(value)) {
      if (value.text === "undefined") return true;
      const declaration = declarationOf(value.text, value);
      return declaration !== undefined && staysHere(declaration);
    }
    if (ts.isCallExpression(value)) {
      const callee = value.expression.getText().replace(/^React\./, "");
      if (/^use(Callback|EffectEvent|Event)$/.test(callee) && value.arguments[0])
        return valueStays(value.arguments[0]);
      return callsStay(value) && ts.isPropertyAccessExpression(value.expression);
    }
    return false;
  };

  /** The first call of the handler in hand that could not be proved, for the list of what is not. */
  let why = "";
  /** One handler inside an object handed down, or no object at all. @returns {boolean} */
  const partStays = (/** @type {ts.Expression} */ object, /** @type {string} */ part) => {
    if (ts.isParenthesizedExpression(object) || ts.isAsExpression(object))
      return partStays(object.expression, part);
    if (ts.isConditionalExpression(object))
      return partStays(object.whenTrue, part) && partStays(object.whenFalse, part);
    if (object.kind === ts.SyntaxKind.NullKeyword || object.getText() === "undefined") return true;
    if (ts.isBinaryExpression(object)) return partStays(object.right, part);
    if (!ts.isObjectLiteralExpression(object)) return false;
    for (const property of object.properties) {
      if (property.name?.getText() !== part) continue;
      if (ts.isPropertyAssignment(property)) return valueStays(property.initializer);
      if (ts.isShorthandPropertyAssignment(property)) return valueStays(property.name);
      if (ts.isMethodDeclaration(property)) return functionStays(property);
    }
    return false;
  };

  /** Every call and every request under this node stays in the browser. @returns {boolean} */
  const callsStay = (/** @type {ts.Node} */ node) => {
    let ok = true;
    const look = (/** @type {ts.Node} */ at) => {
      if (!ok) return;
      if (ts.isAwaitExpression(at) || ts.isCallExpression(at) || ts.isNewExpression(at)) {
        if (!ts.isAwaitExpression(at) && !callStays(at)) {
          ok = false;
          why ||= at.expression.getText().replace(/\s+/g, " ").slice(0, 80);
          return;
        }
      }
      // `form.action = …`, `location.href = …`: a request of its own.
      if (
        ts.isBinaryExpression(at) &&
        at.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        /\.(action|href|src)$/.test(at.left.getText())
      ) {
        ok = false;
        return;
      }
      ts.forEachChild(at, look);
    };
    look(node);
    return ok;
  };

  /** A function handed over by its name; one written in place is read with the rest of the handler. */
  const argumentStays = (/** @type {ts.Expression} */ argument) => {
    if (!ts.isIdentifier(argument)) return true;
    const declaration = declarationOf(argument.text, argument);
    if (declaration === undefined) return true;
    const holds =
      ts.isFunctionDeclaration(declaration) ||
      ts.isImportSpecifier(declaration) ||
      (ts.isVariableDeclaration(declaration) &&
        declaration.initializer !== undefined &&
        (isFunction(declaration.initializer) ||
          /^use(Callback|EffectEvent)\b/.test(declaration.initializer.getText())));
    return (
      !holds ||
      staysHere(declaration) ||
      (ts.isImportSpecifier(declaration) && !/^[a-z]\w*$/.test(argument.text))
    );
  };

  /** @returns {boolean} */
  const callStays = (/** @type {ts.CallExpression | ts.NewExpression} */ call) => {
    const callee = call.expression;
    if (ts.isPropertyAccessExpression(callee)) {
      if (METHODS.has(callee.name.text)) return true;
      // `mode.setSelected(…)`, where `mode` is what a hook of ours gave.
      if (!ts.isIdentifier(callee.expression)) return false;
      const from = declarationOf(callee.expression.text, call);
      return (
        from !== undefined &&
        ts.isVariableDeclaration(from) &&
        from.initializer !== undefined &&
        ts.isCallExpression(from.initializer) &&
        hookGives(from.initializer, callee.name.text)
      );
    }
    if (!ts.isIdentifier(callee)) return false;
    if (TRUSTED.has(callee.text)) return true;
    if (callee.text === "fetch") {
      const options = call.arguments?.[1];
      return (
        options === undefined ||
        (ts.isObjectLiteralExpression(options) &&
          options.properties.every(
            (property) =>
              property.name !== undefined && !/^(method|body)$/.test(property.name.getText()),
          ))
      );
    }
    const declaration = declarationOf(callee.text, call);
    if (declaration === undefined) return GLOBALS.has(callee.text);
    if (ts.isImportSpecifier(declaration) && GLOBALS.has(callee.text)) return true;
    return staysHere(declaration) && (call.arguments ?? []).every(argumentStays);
  };

  /** Words a control may be named by: its own label, the words between its ends. */
  /**
   * Words a name in the JSX stands for: a prop's, wherever the component is used; an entry's of a list
   * (`entry.label`), every `label:` of the files that make the list.
   */
  /** The `label` of an object handed down (`edit={{ label: "Rename", onSelect }}`), if that is what it is. */
  const objectLabels = (
    /** @type {ts.PropertyAccessExpression} */ node,
    /** @type {string[]} */ out,
  ) => {
    if (!ts.isIdentifier(node.expression)) return false;
    const held = declarationOf(node.expression.text, node);
    if (!held || !ts.isBindingElement(held) || !ts.isParameter(held.parent.parent)) return false;
    const uses =
      objects.get(`${ownerName(held)}.${(held.propertyName ?? held.name).getText()}`) ?? [];
    const look = (/** @type {ts.Node} */ at) => {
      if (ts.isPropertyAssignment(at) && at.name.getText() === "label")
        strings(at.initializer, out);
      else ts.forEachChild(at, look);
    };
    for (const use of uses) look(use);
    return uses.length > 0;
  };
  const wordsBehind = (/** @type {ts.Node} */ node, /** @type {string[]} */ out) => {
    if (ts.isIdentifier(node)) {
      const declaration = declarationOf(node.text, node);
      if (
        declaration &&
        ts.isBindingElement(declaration) &&
        ts.isParameter(declaration.parent.parent)
      ) {
        out.push(
          ...(texts.get(
            `${ownerName(declaration)}.${(declaration.propertyName ?? declaration.name).getText()}`,
          ) ?? []),
        );
      }
    } else if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "label" &&
      objectLabels(node, out)
    ) {
      return;
    } else if (ts.isPropertyAccessExpression(node) && node.name.text === "label") {
      const component = componentAround(node);
      const makers = new Set([node.getSourceFile()]);
      for (const [key, values] of handed)
        if (key.startsWith(`${component}.`))
          for (const value of values) makers.add(value.getSourceFile());
      const look = (/** @type {ts.Node} */ at) => {
        if (ts.isPropertyAssignment(at) && at.name.getText() === "label")
          strings(at.initializer, out);
        ts.forEachChild(at, look);
      };
      for (const file of makers) look(file);
    } else if (ts.isConditionalExpression(node)) {
      wordsBehind(node.whenTrue, out);
      wordsBehind(node.whenFalse, out);
    } else if (ts.isBinaryExpression(node)) {
      wordsBehind(node.left, out);
      wordsBehind(node.right, out);
    }
  };
  behind.words = wordsBehind;
  const labelsOf = (/** @type {ts.JsxOpeningLikeElement} */ el) => {
    /** @type {string[]} */
    const labels = [];
    for (const [name, value] of attributes(el)) {
      if (!/^(aria-label|label|title|children|tip)$/.test(name)) continue;
      if (typeof value === "string") labels.push(value);
      else {
        strings(value, labels);
        wordsBehind(value, labels);
      }
    }
    if (ts.isJsxOpeningElement(el)) {
      const inside = (/** @type {readonly ts.JsxChild[]} */ children) =>
        children
          .map((child) => {
            if (ts.isJsxText(child)) return child.text;
            if (ts.isJsxExpression(child) && child.expression)
              return ts.isStringLiteral(child.expression) ? child.expression.text : HOLE;
            return " ";
          })
          .join("")
          .replace(/\s+/g, " ")
          .trim();
      labels.push(inside(el.parent.children));
      const look = (/** @type {ts.Node} */ node) => {
        if (ts.isJsxElement(node)) labels.push(inside(node.children));
        if (ts.isJsxExpression(node) && node.expression) {
          strings(node.expression, labels);
          wordsBehind(node.expression, labels);
        }
        if (!ts.isJsxAttributes(node)) ts.forEachChild(node, look);
      };
      for (const child of el.parent.children) look(child);
    }
    return [
      ...new Set(
        labels.map((label) => label.replace(/&apos;/g, "’").replace(/&ldquo;|&rdquo;/g, '"')),
      ),
    ].filter((label) => /[A-Za-z]{2}/.test(label.replaceAll(HOLE, "")));
  };

  /** @type {Set<string>} */
  const slots = new Set();
  /** @type {Set<string>} */
  const doubtful = new Set();
  /** @type {Set<string>} */
  const inside = new Set();
  /** @type {Set<string>} */
  const doubtfulInside = new Set();
  /** The component's own prop a name stands for: `slot` in `function Row({ slot, onOpen })`. */
  const propOf = (/** @type {ts.Expression | string | undefined} */ value) => {
    if (value === undefined || typeof value === "string" || !ts.isIdentifier(value)) return null;
    const declaration = declarationOf(value.text, value);
    if (
      !declaration ||
      !ts.isBindingElement(declaration) ||
      !ts.isParameter(declaration.parent.parent)
    )
      return null;
    return {
      component: ownerName(declaration),
      prop: (declaration.propertyName ?? declaration.name).getText(),
    };
  };
  /**
   * Each slot a control can have, and whether its press there stays in the browser. A shared row is told
   * its slot and what it opens (`<Row slot="leave-row" onOpen={…}>`), so every use is judged by its own.
   * @type {(slot: ts.Expression | string, handlers: (ts.Expression | string)[], depth?: number) => [string, boolean][]}
   */
  const pressesAt = (slot, handlers, depth = 0) => {
    if (typeof slot === "string")
      return [[slot, handlers.every((each) => typeof each !== "string" && valueStays(each))]];
    const told = propOf(slot);
    if (!told || depth > 3) return [];
    /** @type {[string, boolean][]} */
    const found = [];
    for (const use of elements) {
      if (tagOf(use) !== told.component) continue;
      const given = new Map(attributes(use));
      const at = given.get(told.prop);
      if (at === undefined) continue;
      const theirs = handlers.map((each) => {
        const handed = propOf(each);
        return handed?.component === told.component ? given.get(handed.prop) : each;
      });
      // Nothing to open there: this use has no such button.
      if (theirs.every((each) => each === undefined)) continue;
      found.push(
        ...pressesAt(
          at,
          theirs.filter((each) => each !== undefined),
          depth + 1,
        ),
      );
    }
    return found;
  };
  /** The slot of the part a control stands in: `<li data-slot={slot}>`. */
  const slotAround = (/** @type {ts.Node} */ el) => {
    for (let up = el.parent?.parent; up; up = up.parent) {
      if (!ts.isJsxElement(up)) continue;
      const slot = attributes(up.openingElement).find(([name]) => /^(data-slot|slot)$/.test(name));
      if (slot) return slot[1];
    }
    return null;
  };
  /** @type {Map<string, NamedOpener>} */
  const names = new Map();
  for (const el of elements) {
    const all = attributes(el);
    const handlers = all.filter(([name]) => /^on(Click|Select|Press)$/.test(name));
    if (handlers.length === 0) continue;
    // A submit goes to the form's own action, whatever else its press does.
    const submits = all.some(([name, value]) => name === "type" && value === "submit");
    why = "";
    const ok =
      !submits && handlers.every(([, value]) => typeof value !== "string" && valueStays(value));
    const presses = handlers.map(([, value]) => value);
    for (const [name, value] of all) {
      if (!/^(data-slot|slot|data-action)$/.test(name)) continue;
      for (const [slot, stays] of pressesAt(value, presses))
        (stays && !submits ? slots : doubtful).add(slot);
    }
    const labels = labelsOf(el);
    const hasSlot = all.some(
      ([name, value]) => /^(data-slot|slot|data-action)$/.test(name) && typeof value === "string",
    );
    if (labels.length === 0 && !hasSlot) {
      const around = slotAround(el);
      if (around !== null)
        for (const [slot, stays] of pressesAt(around, presses))
          (stays && !submits ? inside : doubtfulInside).add(slot);
    }
    for (const label of labels) {
      const known = names.get(label);
      if (known) known.proved &&= ok;
      else names.set(label, { words: label, proved: ok });
      const named = names.get(label);
      if (named && !ok) named.why ??= why || (submits ? "submits a form" : "handed down by a prop");
    }
  }
  for (const words of READ_BY_HAND) names.set(words, { words, proved: true });
  for (const slot of doubtful) slots.delete(slot);
  for (const slot of doubtfulInside) inside.delete(slot);
  return { slots, inside, names: [...names.values()] };
}

/**
 * Asks a build's openers about one control on the page: its own slot decides, else the closest name
 * (the pattern with the most words of its own; a tie with an unproved one is unproved).
 * @param {Openers} openers
 */
export function openerCheck(openers) {
  const escape = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = openers.names.map(({ words, proved }) => ({
    proved,
    weight: words.replaceAll(HOLE, "").length,
    pattern: new RegExp(`^${words.split(HOLE).map(escape).join(".*")}$`, "s"),
  }));
  return (
    /** @type {{ own?: string | undefined, slot: string, name: string }} */ { own, slot, name },
  ) => {
    if (own && openers.slots.has(own)) return true;
    const plain = name.replace(/['’]/g, "’");
    let best = { weight: -1, proved: false };
    for (const { pattern, weight, proved } of patterns) {
      if (weight < best.weight || !pattern.test(plain)) continue;
      best = weight > best.weight ? { weight, proved } : { weight, proved: best.proved && proved };
    }
    return best.weight < 0 ? !own && openers.inside.has(slot) : best.proved;
  };
}

/** The pages a checkout has, as routes ("/tasks/[id]"), to see that none is left out of a run. */
export function routesOf(/** @type {string} */ root) {
  const app = join(root, "src/app");
  if (!existsSync(app)) return [];
  /** @type {string[]} */
  const routes = [];
  const walk = (/** @type {string} */ dir, /** @type {string} */ path) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory())
        walk(join(dir, entry.name), /^\(.*\)$/.test(entry.name) ? path : `${path}/${entry.name}`);
      else if (entry.name === "page.tsx") routes.push(path || "/");
    }
  };
  walk(app, "");
  return routes.sort();
}
