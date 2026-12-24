"use client";

import * as React from "react";
import { cn } from "cn";
import { Dialog as DialogPrimitive } from "radix-ui";

import {
  EscapeFromTheStart,
  onLayerEscape,
  onLayerOpenFocus,
  onLayerOutside,
  useLayerReturnFocus,
} from "@/core/ui/keyboard/layer";
import { useOverlayOpenState } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { ModalOpening, ModalSetOpen, useModalOpening } from "@/core/ui/primitives/modal-opening";
import { MODAL_FOOTER, MODAL_HANDLE, MODAL_SURFACE } from "@/core/ui/primitives/modal-surface";
import { useKeyboardLift } from "@/core/ui/viewport/keyboard-lift";
import { XIcon } from "lucide-react";

/**
 * Back (or the phone's back gesture) closes this instead of navigating the page
 * underneath — see `core/ui/overlay/overlay-history`. Wired here rather than at each
 * call site so every dialog in the app gets it, including nested ones.
 */
function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  asking,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root> & {
  /** "Discard this claim?" stands over it (`useDraftGuard`): the question is the layer now. */
  asking?: boolean;
}) {
  const [isOpen, setOpen] = useOverlayOpenState({ open, defaultOpen, onOpenChange, asking });
  const opening = useModalOpening(isOpen);
  return (
    <ModalOpening.Provider value={opening}>
      <ModalSetOpen.Provider value={setOpen}>
        <DialogPrimitive.Root data-slot="dialog" open={isOpen} onOpenChange={setOpen} {...props} />
      </ModalSetOpen.Provider>
    </ModalOpening.Provider>
  );
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  // A way out: closing by it backs the layer's entry out (`overlay-history`, §14.2 a).
  return <DialogPrimitive.Close data-slot="dialog-close" data-dismiss="" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 bg-scrim fixed inset-0 isolate z-50 duration-100 supports-backdrop-filter:backdrop-blur-[var(--veil-blur)]",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ref,
  onEscapeKeyDown,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onPointerDownOutside,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  // A fresh overlay and content per opening, overlay first (`modal-opening.ts`).
  const opening = React.useContext(ModalOpening);
  const returnFocus = useLayerReturnFocus(opening, onCloseAutoFocus);
  // Below `md` it is a bottom sheet: it ends where the on-screen keyboard begins (§14.1).
  const contentRef = useKeyboardLift(true, true, ref);
  return (
    <DialogPortal key={opening}>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={contentRef}
        data-slot="dialog-content"
        className={cn(
          "bg-popover text-popover-foreground ring-foreground/10 text-sm ring-1",
          MODAL_SURFACE,
          "md:max-w-sm",
          className,
        )}
        {...props}
        // Escape closes it as back would; a laptop focuses the first field on open, touch never
        // does (ARCHITECTURE §14.3 rules 4 and 5).
        onEscapeKeyDown={(event) => onLayerEscape(event, onEscapeKeyDown)}
        onOpenAutoFocus={(event) => onLayerOpenFocus(event, onOpenAutoFocus)}
        // Closing hands focus back to what opened it (K1, `useLayerReturnFocus`).
        onCloseAutoFocus={returnFocus}
        // A tap on the backdrop closes it as back would: its entry is backed out (§14.2 a).
        onPointerDownOutside={(event) => onLayerOutside(event, onPointerDownOutside)}
      >
        <div data-slot="dialog-handle" aria-hidden className={MODAL_HANDLE} />
        <EscapeFromTheStart onEscapeKeyDown={onEscapeKeyDown} />
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" data-dismiss="" asChild>
            <Button
              variant="ghost"
              className="absolute top-1 right-1 md:top-2 md:right-2"
              size="icon-sm"
            >
              <XIcon />
              <span className="sr-only">Close</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      // Room for the close button, which is a 44px target on a phone (ARCHITECTURE §14.1).
      className={cn("flex flex-col gap-2 pr-10 md:pr-8", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div data-slot="dialog-footer" className={cn(MODAL_FOOTER, className)} {...props}>
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="secondary" data-dismiss="">
            Close
          </Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("font-heading text-base leading-none font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
