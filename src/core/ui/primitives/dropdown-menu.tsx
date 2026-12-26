"use client";

import * as React from "react";
import { cn } from "cn";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { CheckIcon, ChevronRightIcon } from "lucide-react";

import { onLeavingMenuEscape } from "@/core/ui/keyboard/layer";
import { isOff, menuIsSheet, openOnLift, reachedFor } from "@/core/ui/lazy/press-on-lift";
import { markLive } from "@/core/ui/navigation/attributes";
import { useOverlayOpenState } from "@/core/ui/overlay/overlay-history";

/** Opens or closes the menu a trigger stands in. */
const ToggleMenu = React.createContext<() => void>(() => undefined);
/** Its menu's `ahead`, for the trigger. */
const MenuAhead = React.createContext<(() => void) | undefined>(undefined);

/**
 * An open menu is a layer: back (or the phone's back gesture) closes it before anything under
 * it (ARCHITECTURE §14.2 a) — see `core/ui/overlay/overlay-history`. Choosing an item that
 * opens a dialog is the controller's hand-off case (one close and one open in a commit).
 * `ahead` asks for the code of every window its lines lead to: as a mouse or the keyboard reaches the
 * button, and as it opens, so no line's first tap waits for a file (the owner's walk, 24 Dec 2026).
 */
function DropdownMenu({
  open,
  defaultOpen,
  onOpenChange,
  ahead,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Root> & { ahead?: (() => void) | undefined }) {
  const [isOpen, setOpen] = useOverlayOpenState({ open, defaultOpen, onOpenChange });
  const onOpened = React.useEffectEvent(() => ahead?.());
  React.useEffect(() => {
    if (isOpen) onOpened();
  }, [isOpen]);
  return (
    <ToggleMenu value={() => setOpen(!isOpen)}>
      <MenuAhead value={ahead}>
        <DropdownMenuPrimitive.Root
          data-slot="dropdown-menu"
          open={isOpen}
          onOpenChange={setOpen}
          {...props}
        />
      </MenuAhead>
    </ToggleMenu>
  );
}

function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  return <DropdownMenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />;
}

/**
 * Opens its menu: on a phone as the finger lifts (`openOnLift`), else as Radix does; greyed out, never.
 *
 * **A tap before the page works is kept** (`data-hold-tap`, §14.2 l; 24 Dec 2026: People's ⋯ did nothing in a
 * page's first moment): every ⋯ only opens a menu, so the head script holds the tap and clicks once React has
 * the button. That click is no press (`detail` 0), which Radix would not answer.
 */
function DropdownMenuTrigger({
  ref,
  onPointerDown,
  onPointerUp,
  onClick,
  onPointerEnter,
  onFocus,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  const reached = reachedFor(React.useContext(MenuAhead));
  const toggle = React.useContext(ToggleMenu);
  const lift = openOnLift(toggle);
  const name = React.useId();
  const live = React.useCallback(
    (button: HTMLButtonElement | null) => {
      markLive(button);
      if (typeof ref === "function") return ref(button);
      if (ref) ref.current = button;
    },
    [ref],
  );
  return (
    <DropdownMenuPrimitive.Trigger
      type="button"
      data-slot="dropdown-menu-trigger"
      data-hold-tap={`menu:${name}`}
      {...props}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        reached.onPointerEnter(event);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        reached.onFocus();
      }}
      ref={live}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        // Radix opens nothing on a press whose default is prevented.
        if (menuIsSheet() || isOff(event.currentTarget)) event.preventDefault();
      }}
      onPointerUp={(event) => {
        onPointerUp?.(event);
        lift.onPointerUp(event);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (menuIsSheet()) lift.onClick(event);
        else if (event.detail === 0 && event.currentTarget.dataset.state !== "open") toggle();
      }}
    />
  );
}

/**
 * `focused` stands in a window (a dialog, a sheet, an alert) other than the one the button of `menu` stands in:
 * a window that menu opened. A menu fades out after its choice and must not take the focus from it, or what is
 * typed goes nowhere (24 Dec 2026: 35 of 44 openings with the CPU slowed four times, 11 of 44 slowed twice).
 */
function inWindowOf(menu: EventTarget | null, focused: EventTarget | null): boolean {
  if (!(menu instanceof Element) || !(focused instanceof Element)) return false;
  const layer = focused.closest('[role="dialog"], [role="alertdialog"]');
  // Radix labels the menu with its button's id.
  const button = document.getElementById(menu.getAttribute("aria-labelledby") ?? "");
  return layer !== null && !layer.contains(button);
}

/**
 * The menu's surface. From `md` up a floating menu beside its trigger (surface step 2), as wide as its
 * longest line up to 20 rem (it took its button's width, and most lines broke: 24 Dec 2026). **On a
 * phone it is a bottom sheet** (L5, UX review 2026-10-21: the project ⋯ was a narrow dropdown with
 * wrapped items): full width at the bottom edge above the home indicator, 44 px rows at 16 px, a
 * grab handle, a scrim over the page and, when given, its `title` (the record's name) as a title
 * line over a hairline (PP-sheet-4: every row ⋯ passes one; rows in More's list-item style).
 * Pure CSS (`globals.css`, "Menus as bottom sheets"), so it costs no JavaScript and works the same
 * for the lazily loaded menus; it is still the same layer, so back closes it first (§14.2 a).
 */
function DropdownMenuContent({
  className,
  align = "start",
  sideOffset = 4,
  title,
  children,
  onFocusCapture,
  onCloseAutoFocus,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content> & {
  /** Shown at the top of the phone's sheet only: what the menu is for ("Reel 1"). */
  title?: React.ReactNode;
}) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        align={align}
        className={cn(
          "bg-surface-2 text-popover-foreground ring-foreground/10 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 shadow-floating rounded-menu z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-32 origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto p-1 ring-1 duration-100 data-[state=closed]:overflow-hidden md:w-max md:max-w-80",
          className,
        )}
        {...props}
        // While it fades out, a window it opened may have the focus, and keeps it: the menu takes the focus as
        // the mouse leaves its line (the window came up over it), and gives it to its button once it is gone.
        onFocusCapture={(event) => {
          onFocusCapture?.(event);
          const { currentTarget, relatedTarget } = event;
          if (currentTarget.dataset.state === "closed" && inWindowOf(currentTarget, relatedTarget))
            (relatedTarget as HTMLElement).focus({ preventScroll: true });
        }}
        // Escape in that moment is for the window too, whose own listener may not stand yet.
        onEscapeKeyDown={(event) => {
          onEscapeKeyDown?.(event);
          onLeavingMenuEscape(event);
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          if (inWindowOf(event.target, document.activeElement)) event.preventDefault();
        }}
      >
        <div aria-hidden data-slot="menu-sheet-handle" className="bg-border hidden" />
        {title ? (
          <DropdownMenuPrimitive.Label
            data-slot="menu-sheet-title"
            className="text-muted-foreground border-border mx-3 mb-1 border-b pt-1 pb-2 text-sm font-medium break-words md:hidden"
          >
            {title}
          </DropdownMenuPrimitive.Label>
        ) : null}
        {children}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}

function DropdownMenuGroup({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/dropdown-menu-item focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-[variant=destructive]:*:[svg]:text-destructive pressable-row relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
      // Last, so a caller's own `data-slot` never replaces it: the phone menu's size and indent
      // key on it (globals.css), and "Put on hold…" lost both when it did (v2.0 X1). A caller
      // marks its item with `data-action` instead.
      data-slot="dropdown-menu-item"
    />
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      data-inset={inset}
      className={cn(
        "focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground pressable-row relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-checkbox-item-indicator"
      >
        <DropdownMenuPrimitive.ItemIndicator>
          <CheckIcon />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  );
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return <DropdownMenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />;
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      data-inset={inset}
      className={cn(
        "focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground pressable-row relative flex cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <DropdownMenuPrimitive.ItemIndicator>
          <CheckIcon />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  );
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        "text-muted-foreground px-1.5 py-1 text-xs font-medium data-inset:pl-7",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("bg-border -mx-1 my-1 h-px", className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground ml-auto text-xs tracking-widest",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSub({ ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none data-inset:pl-7 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto" />
    </DropdownMenuPrimitive.SubTrigger>
  );
}

function DropdownMenuSubContent({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.SubContent
      data-slot="dropdown-menu-sub-content"
      className={cn(
        "bg-popover text-popover-foreground ring-foreground/10 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 z-50 min-w-[96px] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-lg p-1 shadow-lg ring-1 duration-100",
        className,
      )}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
