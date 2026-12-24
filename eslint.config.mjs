import boundaries from "eslint-plugin-boundaries";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

// Element patterns are suffix-matched, so `tests/lint-fixtures/src/**` is classified exactly like
// `src/**` and `tests/lint-rules.test.ts` can prove every rule below fires (and stays quiet).

/**
 * `core/` folders that own tables and may hold a database client. Everything else in `core/`
 * (ui, time, errors, lib, permissions, realtime, ...) is denied, like `app/` and every
 * module folder except `data/` (CLAUDE.md engineering rule 3).
 */
const DB_ALLOWED_CORE_AREAS = [
  "db",
  "auth",
  "activity",
  "lists",
  "custom-fields",
  "notifications",
  "storage",
  "drive",
];

/** The only `core/` areas a module's `domain/` may import: pure helpers with no platform tie (ADR-0011). */
const DOMAIN_ALLOWED_CORE_AREAS = ["time", "errors", "lib"];

/**
 * DATA-MODEL §7: the money tables, views and functions. Only `modules/revenue` (and `core/db`'s
 * generated types) may name them. One entry per name; each is matched as a whole identifier, so
 * a function that begins with a table's name (`project_billing_read`) needs its own entry.
 */
const MONEY_NAMES = [
  // tables
  "project_billing",
  "item_billing",
  "cycle_billing",
  "revenue_overrides",
  "project_advances",
  // the month close's frozen snapshot (v3.5; ADR-0007 amendment 2026-11-25)
  "month_snapshots",
  // views
  "item_values_v",
  "revenue_by_client_month_v",
  "revenue_by_cycle_v",
  "revenue_project_lines_v",
  "revenue_advances_v",
  // functions (reads, then writes)
  "project_billing_read",
  "revenue_month_read",
  "billing_set_project",
  "billing_set_cycle_amount",
  "item_value_set",
  "advance_record",
  "advance_return",
  "billing_mark",
  "revenue_override_set",
  "revenue_override_clear",
  // v2.5: the Billing history and the Today line's totals, and "Mark all"'s not-billed-only mark
  "project_billing_history",
  "revenue_month_totals",
  "billing_mark_unbilled",
  // v3.6: the Revenue page's six month rows
  "revenue_months_summary",
  // v4.16: one client's month, for the Owner's hidden line on that client
  "revenue_client_month_read",
  // the views' own functions and the over-amount check (schema app; migration money_reads_scoped)
  "item_values",
  "revenue_cycles",
  "cycle_explicit_total",
  // the month close (v3.5 U2; migration v35_month_close): the Owner's close and its internal builder
  "month_close",
  "month_snapshot_build",
  // the correction, the close screen's read and their internal helpers (v3.5 U3; migration v35_month_correct)
  "month_correct",
  "month_close_read",
  "month_snapshot_figures",
  "month_revenue_changes",
  "month_waiting",
  // the reminder's read and its internal helpers (v3.5 U6; migration v35_month_reminder)
  "month_close_reminder",
  "month_close_reminder_line",
  // the Revenue page's light read of an ended month (v3.5; migration v35_revenue_read_after_v25)
  "month_snapshots_read",
  // the six month rows' close states, which carry a closed month's saved Potential and Achieved, and a
  // closed month's other saved reports (no amount in them, but read from the snapshot) with their
  // internal helpers (22 Dec 2026; migration month_close_saves_reports)
  "month_close_states",
  "month_saved_report",
  "month_snapshot_reports",
  "month_report_changes",
];
const MONEY_RELATIONS = MONEY_NAMES.join("|");

const WALL_CLOCK_MESSAGE =
  "Don't read the wall clock here. Use todayIST()/systemClock from @/core/time (ADR-0008).";
const WALL_CLOCK_SELECTORS = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: WALL_CLOCK_MESSAGE,
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: WALL_CLOCK_MESSAGE,
  },
];

/**
 * ARCHITECTURE §14.2 d: a view control writes its view to the address only through
 * `replaceViewAddress` (`core/ui/navigation/view-address.ts`), which holds the write while the
 * router is fetching; a hand-written address there makes Next load the page in full (2026-10-02).
 * Any `history.replaceState`/`pushState` given an address (a third argument) is caught.
 */
const VIEW_ADDRESS_SELECTORS = [
  {
    selector:
      "CallExpression[callee.property.name=/^(replaceState|pushState)$/][arguments.length>=3]",
    message:
      "Write a view's address with replaceViewAddress() from @/core/ui/navigation/view-address (ARCHITECTURE §14.2 d).",
  },
];

/**
 * ARCHITECTURE §4.4: a server action is only ever sent from a person's tap or submit. Next queues
 * an action sent while a navigation is in flight behind that navigation and holds the new page
 * until the action answers (CI run 37118131079), so a call the app makes on its own goes to a
 * route handler with `fetch` (`core/http/background.ts`). This catches the usual shapes: a value
 * imported from a server action file (`actions/…`, `…-actions`) called, or handed on, anywhere
 * inside a callback given to an effect or a timer (which covers the listeners, Realtime callbacks
 * and promise chains set up there). A callback defined elsewhere and only *called* from such a
 * place is out of its sight: the rule in ARCHITECTURE §4.4 still applies there.
 */
const ACTION_MODULE = /(^|\/)actions(\/|$)|-actions$/;
const BACKGROUND_CALLERS = new Set([
  "useEffect",
  "useLayoutEffect",
  "useInsertionEffect",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "requestIdleCallback",
  "queueMicrotask",
]);
const BACKGROUND_ACTION_MESSAGE =
  "A server action is sent only from a tap or submit: call a route handler with getInBackground()/postInBackground() from @/core/http/background here (ARCHITECTURE §4.4).";

function calleeName(callee) {
  if (callee.type === "Identifier") return callee.name;
  if (callee.type === "MemberExpression" && callee.property.type === "Identifier") {
    return callee.property.name;
  }
  return null;
}

/** Is `node` a function handed to an effect or a timer? */
function isBackgroundCallback(node) {
  const parent = node.parent;
  return (
    (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression") &&
    parent?.type === "CallExpression" &&
    parent.arguments.includes(node) &&
    BACKGROUND_CALLERS.has(calleeName(parent.callee))
  );
}

/**
 * ARCHITECTURE §14.1 (v7.0): a component waits for a server action, or for a function handed to it,
 * only where a lost connection is caught. 21 buttons kept a `pending` of their own around a bare
 * `await`: when the answer never came, the button stayed on "Saving…" and its dialog could not be
 * closed; as many Restores, moves and Undos said nothing at all. What catches it:
 * - `useAction` (a form, a commit) or `answered()` (a one-tap thing), the function given to either, or
 *   to an action's own `run`;
 * - a prop that its component runs inside one of those itself (`CATCHING_PROPS`: add a name only once
 *   the component does; the second half of this rule checks that component);
 * - a `try` with a `catch`, or a `.catch()`.
 * A function declared in the file is followed to every place that calls it or hands it on.
 */
const CATCHING_CALLS = new Set(["useAction", "answered", "run", "sendRead"]);
const CATCHING_PROPS = new Set([
  // ConfirmDialog, ReasonDialog, the delete checks, the one-name dialogs, EditableRecord, the image sheet
  "onConfirm",
  "onSubmit",
  "onSave",
  "onRemove",
  "loadUsage",
  "save",
  // the list and stage editors
  "onAdd",
  "onRename",
  "onMove",
  "ops",
  // the approval groups
  "approve",
  "approveAll",
]);
/** The same for an object's key: the billing sheets' `useSheetCommit`, the list editor's "Also add" question. */
const CATCHING_KEYS = new Set(["request", "onAddToo"]);
/** Who calls these isn't a person: an effect, a timer, a listener. */
const NOBODYS_TAP =
  /^(use(Layout|Insertion)?Effect|setTimeout|setInterval|requestAnimationFrame|requestIdleCallback|addEventListener|subscribe)$/;
const OWN_REREAD_MESSAGE =
  "A re-read nobody tapped for goes through useOwnReread() (core/ui/navigation/own-reread.ts): on a dead signal a bare router.refresh() loads the whole page, and what was typed is gone.";
const UNANSWERED_MESSAGE =
  "Nothing here catches a lost connection: the button would wait for ever, or the tap say nothing. Use useAction (a form, a commit) or answered() (a one-tap thing) from @/core/ui/action (ARCHITECTURE §14.1).";

function isFunction(node) {
  return (
    node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression" ||
    node.type === "FunctionDeclaration"
  );
}

/**
 * Whether what the call rejects with is caught: around it, or where the function it is in is run. A
 * promise nobody waits for (`void send()`) is never caught by what is around it.
 */
function isCaught(sourceCode, call, seen = new Set()) {
  let promise = call;
  while (promise.parent.type === "MemberExpression" && promise.parent.object === promise) {
    const step = promise.parent.parent;
    if (step.type !== "CallExpression" || step.callee !== promise.parent) break;
    const name = calleeName(promise.parent);
    // `.catch(failed)`, or `.then(done, failed)`
    if (name === "catch" || (name === "then" && step.arguments.length === 2)) return true;
    promise = step;
  }
  const { type, operator } = promise.parent;
  if (type === "ExpressionStatement" || (type === "UnaryExpression" && operator === "void")) {
    return false;
  }
  for (
    let child = promise, parent = promise.parent;
    parent;
    child = parent, parent = parent.parent
  ) {
    if (parent.type === "TryStatement" && parent.block === child && parent.handler) return true;
    if (isFunction(child)) return isRunSafely(sourceCode, child, seen);
  }
  return false;
}

/** Whether the function (or the name it goes by) only ever goes where its rejection is caught. */
function isRunSafely(sourceCode, node, seen) {
  if (seen.has(node)) return true;
  seen.add(node);
  const parent = node.parent;
  if (node.type === "FunctionDeclaration") return isNameRunSafely(sourceCode, node, seen);
  switch (parent.type) {
    case "CallExpression":
      if (!parent.arguments.includes(node)) return isCaught(sourceCode, parent, seen);
      if (CATCHING_CALLS.has(calleeName(parent.callee))) return true;
      if (calleeName(parent.callee) === "useCallback") return isRunSafely(sourceCode, parent, seen);
      return (
        isCaught(sourceCode, parent, seen) ||
        isParameterRunSafely(sourceCode, parent, parent.arguments.indexOf(node), seen)
      );
    case "VariableDeclarator":
      return isNameRunSafely(sourceCode, parent, seen);
    case "JSXExpressionContainer":
      return isCatchingProp(sourceCode, parent);
    case "Property":
      return (
        CATCHING_KEYS.has(parent.key.name) ||
        // `ops={{ addStage: … }}`: every function of an object given to such a prop.
        isCatchingProp(sourceCode, parent.parent.parent)
      );
    case "ConditionalExpression":
    case "LogicalExpression":
    case "TSAsExpression":
      return isRunSafely(sourceCode, parent, seen);
    default:
      return false;
  }
}

/** The value of a component's (never an element's) prop that it runs safely itself. */
function isCatchingProp(sourceCode, container) {
  const attribute = container.parent;
  return (
    container.type === "JSXExpressionContainer" &&
    attribute.type === "JSXAttribute" &&
    CATCHING_PROPS.has(attribute.name.name) &&
    /^[A-Z]/.test(sourceCode.getText(attribute.parent.name))
  );
}

function isNameRunSafely(sourceCode, declaration, seen) {
  return isVariableRunSafely(sourceCode, sourceCode.getDeclaredVariables(declaration)[0], seen);
}

/** A function given to a helper of the same file: what the helper does with that parameter. */
function isParameterRunSafely(sourceCode, call, index, seen) {
  if (call.callee.type !== "Identifier") return false;
  const helper = variableOf(sourceCode, call.callee)?.defs[0]?.node;
  const declared = helper?.type === "VariableDeclarator" ? helper.init : helper;
  const parameter = declared && isFunction(declared) ? declared.params[index] : undefined;
  if (parameter?.type !== "Identifier") return false;
  const variable = sourceCode
    .getDeclaredVariables(declared)
    .find((candidate) => candidate.name === parameter.name);
  return isVariableRunSafely(sourceCode, variable, seen);
}

function isVariableRunSafely(sourceCode, variable, seen) {
  const uses = variable?.references.filter((reference) => !reference.init) ?? [];
  return (
    uses.length > 0 &&
    uses.every(({ identifier }) => {
      const parent = identifier.parent;
      return parent.type === "CallExpression" && parent.callee === identifier
        ? isCaught(sourceCode, parent, seen)
        : isRunSafely(sourceCode, identifier, seen);
    })
  );
}

function variableOf(sourceCode, identifier) {
  for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
    const variable = scope.set.get(identifier.name);
    if (variable) return variable;
  }
  return undefined;
}

/** Whether the name is a function handed in: a prop of the component, or a parameter. */
function isHandedIn(sourceCode, identifier) {
  const variable = variableOf(sourceCode, identifier);
  return Boolean(variable?.defs.some((definition) => definition.type === "Parameter"));
}

/**
 * docs/DESIGN.md §8: screens use the design tokens and nothing else. Checked in every string and
 * template literal (class names, `cn(...)`, `cva(...)`, constants) and in inline `style` sizes:
 * a raw colour (hex, rgb()/hsl()/oklch()…, a Tailwind palette colour, `text-white`), a one-off
 * font size (`text-[11px]`, `text-3xl` and up), a one-off radius (`rounded-[4px]`, `rounded-xs`,
 * `rounded-2xl` and up) or a one-off shadow (`shadow-[…]`, `shadow-xs`, `shadow-2xl`…). Tokens
 * themselves (`bg-danger`, `rounded-card`, `shadow-floating`, `text-[var(--x)]`) pass.
 */
const CLASS_START = String.raw`(?:^|[\s:!"'\x60(])`;
const CLASS_END = String.raw`(?=$|[\s/"'\x60)])`;
const PALETTE =
  "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const COLOUR_UTILITIES =
  "bg|text|border(?:-[trblxyse])?|ring|ring-offset|outline|fill|stroke|from|via|to|divide|decoration|accent|caret|placeholder|shadow";
const DESIGN_TOKEN_CHECKS = [
  {
    id: "colour",
    message:
      "A raw colour: use a colour token (docs/DESIGN.md §4; a new colour is a token in globals.css first).",
    patterns: [
      /(?<![\w&/=?])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![\w-])/,
      /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/,
      new RegExp(
        `${CLASS_START}-?(?:${COLOUR_UTILITIES})-(?:(?:${PALETTE})-\\d{2,3}|white|black)${CLASS_END}`,
      ),
    ],
  },
  {
    id: "fontSize",
    message:
      "A one-off font size: use the six-step type scale, text-xs to text-2xl (docs/DESIGN.md §2).",
    patterns: [
      new RegExp(`${CLASS_START}text-\\[(?:length:)?(?:[\\d.]+(?:px|rem|em)|calc|clamp|min|max)`),
      new RegExp(`${CLASS_START}text-[3-9]xl${CLASS_END}`),
    ],
  },
  {
    id: "radius",
    message:
      "A one-off radius: use rounded-control/sm/md (6px), rounded-card/lg (10px), rounded-sheet/xl (12px) or rounded-full (docs/DESIGN.md §5).",
    patterns: [
      new RegExp(
        `${CLASS_START}rounded(?:-[trblse]{1,2})?-(?:\\[[^\\]]*\\]|xs|[2-4]xl)${CLASS_END}`,
      ),
    ],
  },
  {
    id: "shadow",
    message:
      "A one-off shadow: use shadow-raised/sm, shadow-floating/md or shadow-modal/lg (docs/DESIGN.md §3).",
    patterns: [new RegExp(`${CLASS_START}shadow-(?:\\[[^\\]]*\\]|2xs|xs|2xl|inner)${CLASS_END}`)],
  },
];
/**
 * The files that held design-token exceptions when `maxoff/design-tokens` landed (v1.8 V1,
 * 2026-10-20). Screens and components move onto the tokens in V2–V4 and leave this list as they
 * do (PROGRESS, Ideas / tech debt). The last group are exceptions by nature: HTML email has no
 * CSS variables, and the browser's theme-colour meta needs the page colour itself.
 */
const DESIGN_TOKEN_EXCEPTIONS = [
  // By nature, staying: HTML email (no CSS variables), the theme-colour meta, the error page that
  // renders without the app's CSS, the launch mark, a JPEG's white backing, and colours that are
  // data (a client's brand swatches, a list's or a custom field's colour, an event's colour, the
  // task-type palette) with their hex validation messages.
  "core/notifications/email-content.ts",
  "core/notifications/digest-content.ts",
  "core/notifications/weekly-digest-content.ts",
  "core/notifications/morning-message-content.ts",
  "modules/team/domain/invite.ts",
  "core/ui/theme/theme-color.ts",
  "app/global-error.tsx",
  "core/ui/pwa/launch-intro.tsx",
  "core/storage/client/upload.ts",
  "modules/clients/components/brand-record.tsx",
  "modules/clients/domain/schemas.ts",
  "core/custom-fields/components/custom-fields-form.tsx",
  "core/custom-fields/schema.ts",
  "core/lists/schemas.ts",
  "modules/calendar/domain/calendar.ts",
  "modules/tasks/domain/task-types.ts",
];

/** Inline `style` sizes that bypass the tokens: `style={{ fontSize: 11 }}`. */
const STYLE_KEYS = { fontSize: "fontSize", borderRadius: "radius", boxShadow: "shadow" };

const maxoffPlugin = {
  rules: {
    "design-tokens": {
      meta: {
        type: "problem",
        docs: {
          description: "Screens use the design tokens and nothing else (docs/DESIGN.md §8).",
        },
        messages: Object.fromEntries(DESIGN_TOKEN_CHECKS.map((check) => [check.id, check.message])),
        schema: [],
      },
      create(context) {
        const check = (node, text) => {
          for (const { id, patterns } of DESIGN_TOKEN_CHECKS) {
            if (patterns.some((pattern) => pattern.test(text))) {
              context.report({ node, messageId: id });
              return;
            }
          }
        };
        return {
          Literal(node) {
            if (typeof node.value === "string") check(node, node.value);
          },
          TemplateElement(node) {
            check(node, node.value.raw);
          },
          Property(node) {
            const key = node.key.type === "Identifier" ? node.key.name : node.key.value;
            const id = STYLE_KEYS[key];
            if (!id || node.value.type !== "Literal") return;
            if (typeof node.value.value === "string" && node.value.value.startsWith("var(")) return;
            context.report({ node: node.value, messageId: id });
          },
        };
      },
    },
    "no-background-action": {
      meta: {
        type: "problem",
        docs: { description: BACKGROUND_ACTION_MESSAGE },
        messages: { background: BACKGROUND_ACTION_MESSAGE },
        schema: [],
      },
      create(context) {
        const actions = new Set();
        const namespaces = new Set();
        const isAction = (node) =>
          (node.type === "Identifier" && actions.has(node.name)) ||
          (node.type === "MemberExpression" &&
            node.object.type === "Identifier" &&
            namespaces.has(node.object.name));
        const inBackground = (node) =>
          context.sourceCode.getAncestors(node).some(isBackgroundCallback);
        return {
          ImportDeclaration(node) {
            if (node.importKind === "type" || !ACTION_MODULE.test(String(node.source.value))) {
              return;
            }
            for (const specifier of node.specifiers) {
              if (specifier.importKind === "type") continue;
              if (specifier.type === "ImportNamespaceSpecifier") {
                namespaces.add(specifier.local.name);
              } else actions.add(specifier.local.name);
            }
          },
          CallExpression(node) {
            // An action called inside an effect's or a timer's callback...
            if (isAction(node.callee) && inBackground(node)) {
              context.report({ node, messageId: "background" });
              return;
            }
            // ...or handed to one (`setTimeout(markRead, 100)`, `.then(markRead)` inside one).
            const handed = node.arguments.find(isAction);
            if (handed && (BACKGROUND_CALLERS.has(calleeName(node.callee)) || inBackground(node))) {
              context.report({ node: handed, messageId: "background" });
            }
          },
        };
      },
    },
    "own-reread": {
      meta: {
        type: "problem",
        docs: { description: OWN_REREAD_MESSAGE },
        messages: { bare: OWN_REREAD_MESSAGE },
        schema: [],
      },
      create: (context) => ({
        CallExpression(node) {
          if (node.callee.type !== "MemberExpression" || calleeName(node.callee) !== "refresh")
            return;
          if (!/router$/i.test(context.sourceCode.getText(node.callee.object))) return;
          for (let up = node.parent; up; up = up.parent) {
            if (up.type !== "CallExpression") continue;
            const name = up.callee.type === "Identifier" ? up.callee.name : calleeName(up.callee);
            if (/^(rereadPage|rereadByItself)$/.test(name ?? "")) return;
            if (NOBODYS_TAP.test(name ?? "")) return context.report({ node, messageId: "bare" });
          }
        },
      }),
    },
    "answered-action": {
      meta: {
        type: "problem",
        docs: { description: UNANSWERED_MESSAGE },
        messages: { unanswered: UNANSWERED_MESSAGE },
        schema: [],
      },
      create(context) {
        const actions = new Set();
        /** Waited for here: `await call()`, or `call().then(…)`. */
        const isWaitedFor = (call) =>
          call.parent.type === "AwaitExpression" ||
          (call.parent.type === "MemberExpression" && calleeName(call.parent) === "then");
        return {
          ImportDeclaration(node) {
            if (node.importKind === "type" || !ACTION_MODULE.test(String(node.source.value))) {
              return;
            }
            for (const specifier of node.specifiers) {
              // A file such as `use-client-actions` holds a hook, never an action.
              if (specifier.importKind !== "type" && !/^use[A-Z]/.test(specifier.local.name)) {
                actions.add(specifier.local.name);
              }
            }
          },
          CallExpression(node) {
            if (node.callee.type !== "Identifier") return;
            const { sourceCode } = context;
            const waits =
              actions.has(node.callee.name) ||
              (isWaitedFor(node) && isHandedIn(sourceCode, node.callee));
            if (waits && !isCaught(sourceCode, node)) {
              context.report({ node, messageId: "unanswered" });
            }
          },
        };
      },
    },
  },
};

const MONEY_MESSAGE =
  "Money tables, views and functions are named only inside modules/revenue (CLAUDE.md invariant 2, ADR-0007).";
// Whole identifiers, so `.from("project_billing")`, `.rpc("revenue_month_read")`,
// `Tables<"item_billing">`, "rpc/project_billing_read" and an embedded select like
// "id, project_billing(amount)" all fail, while a longer name that only contains one
// ("item_billing_mark_added") does not. Only string and template literals are checked;
// identifiers (`row.project_billing`) are not, and pgTAP proves RLS behind them.
const MONEY_PATTERN = `/(^|[^A-Za-z0-9_])(${MONEY_RELATIONS})([^A-Za-z0-9_]|$)/`;
const MONEY_SELECTORS = [
  { selector: `Literal[value=${MONEY_PATTERN}]`, message: MONEY_MESSAGE },
  { selector: `TemplateElement[value.raw=${MONEY_PATTERN}]`, message: MONEY_MESSAGE },
];

/**
 * ADR-0007 amendment 2026-09-27: a member's own expense claims are money too, sealed in
 * `modules/expenses` the way revenue is sealed in `modules/revenue`. Same word-bounded check.
 */
const EXPENSE_MESSAGE =
  "Expense claims are read and written only through modules/expenses (ADR-0007 amendment 2026-09-27).";
const EXPENSE_PATTERN = "/(^|[^A-Za-z0-9_])(expense_claims)([^A-Za-z0-9_]|$)/";
const EXPENSE_SELECTORS = [
  { selector: `Literal[value=${EXPENSE_PATTERN}]`, message: EXPENSE_MESSAGE },
  { selector: `TemplateElement[value.raw=${EXPENSE_PATTERN}]`, message: EXPENSE_MESSAGE },
];

const BUTTON_COLOUR_MESSAGE =
  "Buttons get their colour from a variant (primary, danger, destructive, secondary, ghost, strong), never from classes: the action colour rule, docs/DESIGN.md §4 (ADR-0015).";
/**
 * The action colour rule's lint half (docs/DESIGN.md §4): outside `core/ui/primitives`, a
 * `<Button>`, a `<button>` or `buttonVariants(...)` may not carry colour classes or hex values.
 * Checked in string and template literals anywhere inside `className` (including `cn(...)`).
 */
const BUTTON_COLOUR = String.raw`/(^|[\s:])(bg-(red-[0-9]+|black|white|brand|primary|destructive|strong|danger)|text-(white|black|red-[0-9]+|brand|primary-foreground)|border-(red-[0-9]+|brand|primary))([\s/]|$)|#[0-9a-fA-F]{3,8}/`;
const BUTTON_COLOUR_SELECTORS = [
  "JSXOpeningElement[name.name=/^(Button|button)$/] JSXAttribute[name.name='className'] Literal",
  "JSXOpeningElement[name.name=/^(Button|button)$/] JSXAttribute[name.name='className'] TemplateElement",
  "CallExpression[callee.name='buttonVariants'] Property[key.name='className'] Literal",
].map((scope) => ({
  selector: `${scope}[${scope.endsWith("TemplateElement") ? "value.raw" : "value"}=${BUTTON_COLOUR}]`,
  message: BUTTON_COLOUR_MESSAGE,
}));

const DB_MESSAGE =
  "Only data/ layers and the listed core/ areas touch the database (CLAUDE.md rule 3). Type imports are fine.";
/** The Supabase packages themselves. `core/db` imports are checked by the boundaries policy below. */
const DB_CLIENT_PACKAGES = {
  paths: ["@supabase/supabase-js", "@supabase/ssr"].map((name) => ({
    name,
    message: DB_MESSAGE,
    allowTypeImports: true,
  })),
};

const OVERLAY_MESSAGE =
  "Overlays come from @/core/ui/primitives (Sheet, Dialog, AlertDialog), whose roots register with the back-gesture controller (core/ui/overlay). Radix is imported only inside core/ui/primitives.";
/** Radix itself: reaching past our roots is the only way to get an overlay back ignores. */
const RADIX_IMPORTS = {
  paths: [{ name: "radix-ui", message: OVERLAY_MESSAGE }],
  patterns: [{ group: ["@radix-ui/*", "radix-ui/*"], message: OVERLAY_MESSAGE }],
};

/** ESLint replaces a rule's options per block, so every block that sets the rule merges these. */
function restrictedImports(...sets) {
  return {
    paths: sets.flatMap((set) => set.paths ?? []),
    patterns: sets.flatMap((set) => set.patterns ?? []),
  };
}

const PLATFORM_MESSAGE =
  "modules/*/domain is platform-free: no react, next, server-only or client-only (ADR-0011).";
// ESLint replaces rule options per block, so the domain block repeats the Supabase paths.
const PLATFORM_IMPORTS = {
  paths: [
    ...["react", "react-dom", "next", "server-only", "client-only"].map((name) => ({
      name,
      message: PLATFORM_MESSAGE,
    })),
    ...DB_CLIENT_PACKAGES.paths,
  ],
  patterns: [{ group: ["react/*", "react-dom/*", "next/*"], message: PLATFORM_MESSAGE }],
};

const DOM_GLOBALS = [
  "window",
  "document",
  "navigator",
  "location",
  "history",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "HTMLElement",
  "Element",
  "Event",
  "CustomEvent",
  "MutationObserver",
  "DOMParser",
  "requestAnimationFrame",
  "alert",
  "confirm",
  "prompt",
].map((name) => ({
  name,
  message: "modules/*/domain is platform-free: no DOM globals (ADR-0011).",
}));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // CLAUDE.md Definition of Done: no console.log left behind.
      // warn/error are allowed so real problems can still surface in logs.
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      // ADR-0008: business dates come from core/time, never from the wall clock.
      "no-restricted-syntax": [
        "error",
        ...WALL_CLOCK_SELECTORS,
        ...BUTTON_COLOUR_SELECTORS,
        ...VIEW_ADDRESS_SELECTORS,
      ],
    },
  },

  // ARCHITECTURE §4.4: no server action from an effect or a timer (see BACKGROUND_CALLERS).
  {
    files: ["**/src/**/*.{ts,tsx}"],
    plugins: { maxoff: maxoffPlugin },
    rules: { "maxoff/no-background-action": "error" },
  },

  // ARCHITECTURE §14.1: a component's wait for a server action is always caught (see CATCHING_CALLS).
  {
    files: ["**/src/**/components/**/*.tsx", "**/src/core/ui/**/*.tsx", "**/src/app/**/*.tsx"],
    ignores: ["**/src/**/*.test.tsx"],
    plugins: { maxoff: maxoffPlugin },
    rules: { "maxoff/answered-action": "error" },
  },

  // The owner's walk, 24 Dec 2026: nothing the app reads again by itself may replace the page.
  {
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/src/**/*.test.{ts,tsx}"],
    plugins: { maxoff: maxoffPlugin },
    rules: { "maxoff/own-reread": "error" },
  },

  // docs/DESIGN.md §8: screens use the design tokens and nothing else. Tests may name raw values
  // (they check the tokens); DESIGN_TOKEN_EXCEPTIONS are the files that held exceptions when the
  // rule landed (2026-10-20), moving onto the tokens in V2–V4 (PROGRESS, Ideas / tech debt).
  {
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: [
      "**/src/**/*.test.{ts,tsx}",
      "**/src/modules/*/tests/**",
      ...DESIGN_TOKEN_EXCEPTIONS.map((file) => `**/src/${file}`),
    ],
    plugins: { maxoff: maxoffPlugin },
    rules: { "maxoff/design-tokens": "error" },
  },

  // ARCHITECTURE §3.1: app → modules (index.ts only) → core. Core never imports modules.
  {
    files: ["**/src/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        // Most specific first: the first descriptor that matches a folder level wins.
        { type: "module-domain", pattern: "src/modules/*/domain", capture: ["module"] },
        { type: "module-data", pattern: "src/modules/*/data", capture: ["module"] },
        { type: "module-actions", pattern: "src/modules/*/actions", capture: ["module"] },
        { type: "module-components", pattern: "src/modules/*/components", capture: ["module"] },
        { type: "module-tests", pattern: "src/modules/*/tests", capture: ["module"] },
        { type: "module", pattern: "src/modules/*", capture: ["module"] },
        { type: "core", pattern: "src/core/*", capture: ["area"] },
        { type: "app", pattern: "src/app" },
        // Files directly under src/ (proxy.ts, instrumentation.ts) follow the app rules.
        { type: "root", pattern: "src" },
      ],
    },
    rules: {
      // Every file under src/ must belong to one of the elements above.
      "boundaries/no-unknown-files": "error",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          message:
            "{{from.element.type}} may not import {{to.element.type}} here (ARCHITECTURE §3.1).",
          // The last matching policy wins, so the general ones come first.
          policies: [
            {
              from: { element: { type: ["app", "root"] } },
              allow: {
                to: [
                  { element: { type: "core" } },
                  { element: { type: "module", fileInternalPath: "index.ts" } },
                  // Client components one file at a time (ADR-0011 amendment, task 2.8): a
                  // barrel of client components is not tree-shaken per route. Only
                  // components/; data/, domain/ and actions/ stay behind index.ts.
                  // `tests/module-components.test.ts` holds these imports to "use client" files.
                  { element: { type: "module-components" } },
                ],
              },
            },
            {
              from: { element: { type: "core" } },
              allow: { to: { element: { type: "core" } } },
              message: "core never imports modules (ARCHITECTURE §3.1).",
            },
            {
              from: { element: { type: "module*" } },
              allow: {
                to: [
                  {
                    element: {
                      type: "module*",
                      captured: { module: "{{from.element.captured.module}}" },
                    },
                  },
                  { element: { type: "core" } },
                  { element: { type: "module", fileInternalPath: "index.ts" } },
                ],
              },
              message: "Another module is reachable only through its index.ts (ARCHITECTURE §3.1).",
            },
            // ADR-0011: domain is platform-free, so it sees only its own domain and pure core helpers.
            {
              from: { element: { type: "module-domain" } },
              disallow: { to: { element: { type: "*" } } },
              message:
                "modules/*/domain may import only its own domain and core/{time,errors,lib} (ADR-0011).",
            },
            {
              from: { element: { type: "module-domain" } },
              allow: {
                to: [
                  {
                    element: {
                      type: "module-domain",
                      captured: { module: "{{from.element.captured.module}}" },
                    },
                  },
                  { element: { type: "core", captured: { area: DOMAIN_ALLOWED_CORE_AREAS } } },
                ],
              },
            },
            // Generated row and enum types (`Tables<>`, `Enums<>`) are platform-free data shapes.
            {
              from: { element: { type: "module-domain" } },
              dependency: { kind: "type" },
              allow: { to: { element: { type: "core", captured: { area: "db" } } } },
            },
            // CLAUDE.md rule 3: a database client is held only by data/ layers and the core
            // areas that own tables. Type-only imports never touch the database, so they pass.
            {
              from: { element: { type: "*" } },
              dependency: { kind: "value" },
              disallow: { to: { element: { type: "core", captured: { area: "db" } } } },
              message: DB_MESSAGE,
            },
            {
              from: [
                { element: { type: "module-data" } },
                { element: { type: "core", captured: { area: DB_ALLOWED_CORE_AREAS } } },
              ],
              allow: { to: { element: { type: "core", captured: { area: "db" } } } },
            },
            // 3c.1: `/api/health` is the one route that reads the database outside a data/
            // layer, through `core/db/health` alone: a HEAD count that returns no data, so
            // UptimeRobot keeps the free Supabase project awake (ADR-0003). By file, on purpose.
            {
              from: { element: { type: "app" } },
              allow: {
                to: {
                  element: {
                    type: "core",
                    captured: { area: "db" },
                    fileInternalPath: "health.ts",
                  },
                },
              },
            },
          ],
        },
      ],
    },
  },

  // CLAUDE.md rule 3: only data/ layers (and the core areas that own tables) touch the database.
  {
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: [
      "**/src/modules/*/data/**",
      ...DB_ALLOWED_CORE_AREAS.map((area) => `**/src/core/${area}/**`),
    ],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        restrictedImports(DB_CLIENT_PACKAGES, RADIX_IMPORTS),
      ],
    },
  },
  // The database areas above skip that block, but not the overlay rule.
  {
    files: [
      "**/src/modules/*/data/**/*.{ts,tsx}",
      ...DB_ALLOWED_CORE_AREAS.map((area) => `**/src/core/${area}/**/*.{ts,tsx}`),
    ],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", RADIX_IMPORTS] },
  },
  // Task 1.5 / the 2.3 fix: the primitives are where Radix is wrapped and registered.
  {
    files: ["**/src/core/ui/primitives/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", DB_CLIENT_PACKAGES] },
  },

  // ADR-0011: modules/*/domain must stay usable from a native app or a plain script.
  {
    files: ["**/src/modules/*/domain/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        restrictedImports(PLATFORM_IMPORTS, RADIX_IMPORTS),
      ],
      "no-restricted-globals": ["error", ...DOM_GLOBALS],
    },
  },

  // CLAUDE.md invariant 2: money is Owner-only and readable only through modules/revenue.
  {
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/src/modules/revenue/**", "**/src/core/db/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...WALL_CLOCK_SELECTORS,
        ...VIEW_ADDRESS_SELECTORS,
        ...MONEY_SELECTORS,
        ...EXPENSE_SELECTORS,
        ...BUTTON_COLOUR_SELECTORS,
      ],
    },
  },
  // modules/expenses names its own table; revenue's relations stay closed to it.
  {
    files: ["**/src/modules/expenses/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...WALL_CLOCK_SELECTORS,
        ...VIEW_ADDRESS_SELECTORS,
        ...MONEY_SELECTORS,
        ...BUTTON_COLOUR_SELECTORS,
      ],
    },
  },
  // The primitives are where button colours are defined (the variants themselves).
  {
    files: ["**/src/core/ui/primitives/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...WALL_CLOCK_SELECTORS,
        ...VIEW_ADDRESS_SELECTORS,
        ...MONEY_SELECTORS,
        ...EXPENSE_SELECTORS,
      ],
    },
  },
  {
    // The one place that may read the clock. Tests build explicit instants instead.
    files: ["src/core/time/**"],
    rules: { "no-restricted-syntax": "off" },
  },
  // The service worker is plain JS in public/ (no build step) and runs in a worker scope.
  {
    files: ["public/sw.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        self: "readonly",
        caches: "readonly",
        fetch: "readonly",
        Response: "readonly",
        URL: "readonly",
        Promise: "readonly",
        console: "readonly",
      },
    },
  },
  // Must stay last: turns off the rules Prettier owns.
  prettier,
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // MaxOff:
    ".open-next/**",
    ".wrangler/**",
    "coverage/**",
    "playwright-report/**",
    "blob-report/**",
    "blob-report-bulk/**",
    "all-blob-reports/**",
    // Subagent worktrees (cloud sessions build in them; each is a repo of its own):
    ".claude/worktrees/**",
    "test-results/**",
    "supabase/migrations/**",
    // Deliberate violations, linted only by tests/lint-rules.test.ts.
    "tests/lint-fixtures/**",
    // Local design tooling (git-ignored), e.g. screenshot scripts.
    ".impeccable/**",
  ]),
]);

export default eslintConfig;
