"use client";

import * as React from "react";
import { cn } from "cn";
import { AlertDialog as AlertDialogPrimitive } from "radix-ui";

import { EscapeFromTheStart, onLayerEscape, useLayerReturnFocus } from "@/core/ui/keyboard/layer";
import { useOverlayOpenState } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { ModalOpening, ModalSetOpen, useModalOpening } from "@/core/ui/primitives/modal-opening";
import { MODAL_FOOTER, MODAL_HANDLE, MODAL_SURFACE } from "@/core/ui/primitives/modal-surface";
import { useKeyboardLift } from "@/core/ui/viewport/keyboard-lift";

/**
 * Back (or the phone's back gesture) closes this instead of navigating the page
 * underneath — see `core/ui/overlay/overlay-history`. Wired here rather than at each
 * call site so every alert-dialog in the app gets it, including nested ones.
 */
function AlertDialog({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  const [isOpen, setOpen] = useOverlayOpenState({ open, defaultOpen, onOpenChange });
  const opening = useModalOpening(isOpen);
  return (
    <ModalOpening.Provider value={opening}>
      <ModalSetOpen.Provider value={setOpen}>
        <AlertDialogPrimitive.Root
          data-slot="alert-dialog"
          open={isOpen}
          onOpenChange={setOpen}
          {...props}
        />
      </ModalSetOpen.Provider>
    </ModalOpening.Provider>
  );
}

function AlertDialogTrigger({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>) {
  return <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />;
}

function AlertDialogPortal({ ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Portal>) {
  return <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />;
}

function AlertDialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Overlay>) {
  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      className={cn(
        "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 bg-scrim fixed inset-0 z-50 duration-100 supports-backdrop-filter:backdrop-blur-[var(--veil-blur)]",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogContent({
  className,
  size = "default",
  children,
  ref,
  onEscapeKeyDown,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  size?: "default" | "sm";
}) {
  // A fresh overlay and content per opening, overlay first (`modal-opening.ts`).
  const opening = React.useContext(ModalOpening);
  const returnFocus = useLayerReturnFocus(opening, onCloseAutoFocus);
  // Below `md` it is a bottom sheet: it ends where the on-screen keyboard begins (§14.1).
  const contentRef = useKeyboardLift(true, true, ref);
  return (
    <AlertDialogPortal key={opening}>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Content
        ref={contentRef}
        data-slot="alert-dialog-content"
        data-size={size}
        className={cn(
          "group/alert-dialog-content bg-popover text-popover-foreground ring-foreground/10 ring-1",
          MODAL_SURFACE,
          "md:data-[size=default]:max-w-sm md:data-[size=sm]:max-w-xs",
          className,
        )}
        {...props}
        // Escape closes it as back would (ARCHITECTURE §14.3 rule 4). Focus on open is Radix's
        // own for an alert: Cancel, never the commit.
        onEscapeKeyDown={(event) => onLayerEscape(event, onEscapeKeyDown)}
        // Closing hands focus back to what opened it (K1, `useLayerReturnFocus`).
        onCloseAutoFocus={returnFocus}
      >
        <div data-slot="alert-dialog-handle" aria-hidden className={MODAL_HANDLE} />
        <EscapeFromTheStart onEscapeKeyDown={onEscapeKeyDown} />
        {children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  );
}

function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(
        // Left-aligned from the start at `size=default`: as a bottom sheet on a phone this is a
        // panel, not a centred alert, and it reads like the rest of the app (ARCHITECTURE §14.1).
        "grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center group-data-[size=default]/alert-dialog-content:place-items-start group-data-[size=default]/alert-dialog-content:text-left has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-4 group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        MODAL_FOOTER,
        // The two-up `sm` layout is a desktop shape; on a phone the buttons always stack.
        "md:group-data-[size=sm]/alert-dialog-content:grid md:group-data-[size=sm]/alert-dialog-content:grid-cols-2",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-media"
      className={cn(
        "bg-muted mb-2 inline-flex size-10 items-center justify-center rounded-md sm:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-6",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn(
        "font-heading text-base font-medium [overflow-wrap:anywhere] sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm text-balance md:text-pretty *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogAction({
  className,
  variant = "primary",
  size = "default",
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button variant={variant} size={size} asChild>
      <AlertDialogPrimitive.Action
        data-slot="alert-dialog-action"
        className={cn(className)}
        {...props}
      />
    </Button>
  );
}

function AlertDialogCancel({
  className,
  variant = "secondary",
  size = "default",
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button variant={variant} size={size} asChild>
      <AlertDialogPrimitive.Cancel
        data-slot="alert-dialog-cancel"
        data-dismiss=""
        className={cn(className)}
        {...props}
      />
    </Button>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
};
