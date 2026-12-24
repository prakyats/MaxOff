import { cva, type VariantProps } from "class-variance-authority";

/**
 * The action colour rule (ADR-0015 and its 2026-10-21 amendment, the owner-approved colour plan;
 * docs/DESIGN.md §4): red is final or destructive, Forest green is a positive final decision.
 * Seven variants, no others:
 *
 * - `primary`: neutral solid, **the everyday commit** (Save, Create, Send, Start day). At most one
 *   solid commit visible per layer: screen, dialog, sheet or floating sticky bar (checked by the
 *   e2e fixture). Disabled is muted, not faded.
 * - `approve`: Forest green solid (`#15803D`, white text, both themes), **a positive final
 *   decision**: Approve, Approve all, Mark done, Grant comp leave. It counts as the layer's one
 *   solid; a trigger that only opens the commit's layer (Approve all, a task's Mark done) passes
 *   `opens`.
 * - `danger`: solid red, **the commit of a destructive action**, named for it ("Discard changes",
 *   "Remove Diwali", "Reject claim"), inside its confirmation only. It counts as the layer's one
 *   commit. `ConfirmDialog` / `ReasonDialog` choose it when told the act is `destructive`.
 * - `destructive`: red outline and red text, a destructive action **before** its confirmation.
 * - `secondary`: neutral outline (`--control-border`, ≥ 3:1), second choices: Review, Edit,
 *   Correct, Request changes, Send back, Keep it.
 * - `ghost`: icon and utility buttons.
 * - `strong`: neutral solid (black in light, white in dark): a trigger that opens a form or a
 *   confirmation where the commit happens (a FAB, New task, Add person).
 *
 * Colour classes on buttons outside `core/ui/primitives` are a lint error.
 */
export const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-button border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap pressable outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground",
        danger:
          "bg-destructive-solid text-destructive-solid-foreground hover:bg-destructive-solid/90 disabled:bg-muted disabled:text-muted-foreground",
        // The Forest green approve commit (colour plan, owner 2026-10-21): Approve, Approve all,
        // Mark done, Grant comp leave. One solid a layer.
        approve:
          "bg-approve text-approve-foreground hover:bg-approve/90 disabled:bg-muted disabled:text-muted-foreground",
        strong:
          "bg-strong text-strong-foreground hover:bg-strong/85 disabled:bg-muted disabled:text-muted-foreground",
        secondary:
          "border-button-line bg-button-fill text-foreground hover:bg-button-fill-hover aria-expanded:bg-button-fill-hover disabled:opacity-50",
        destructive:
          "border-destructive text-destructive hover:bg-destructive/10 disabled:opacity-50",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50 disabled:opacity-50",
      },
      size: {
        default:
          "h-(--button-h) gap-1.5 px-(--button-px) has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-button-sm px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-(--button-h-sm) gap-1 rounded-button-sm px-2.5 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-(--button-h)",
        "icon-xs":
          "size-6 rounded-button-sm in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-(--button-h-sm) rounded-button-sm in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;
