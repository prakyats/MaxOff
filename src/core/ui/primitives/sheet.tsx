"use client";

import * as React from "react";
import { cn } from "cn";
import { Dialog as SheetPrimitive } from "radix-ui";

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
import { useKeyboardLift } from "@/core/ui/viewport/keyboard-lift";
import { XIcon } from "lucide-react";

/**
 * Back (or the phone's back gesture) closes this instead of navigating the page
 * underneath — see `core/ui/overlay/overlay-history`. Wired here rather than at each
 * call site so every sheet in the app gets it, including nested ones.
 */
function Sheet({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const [isOpen, setOpen] = useOverlayOpenState({ open, defaultOpen, onOpenChange });
  const opening = useModalOpening(isOpen);
  return (
    <ModalOpening.Provider value={opening}>
      <ModalSetOpen.Provider value={setOpen}>
        <SheetPrimitive.Root data-slot="sheet" open={isOpen} onOpenChange={setOpen} {...props} />
      </ModalSetOpen.Provider>
    </ModalOpening.Provider>
  );
}

function SheetTrigger({ ...props }: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: React.ComponentProps<typeof SheetPrimitive.Close>) {
  // A way out: closing by it backs the layer's entry out (`overlay-history`, §14.2 a).
  return <SheetPrimitive.Close data-slot="sheet-close" data-dismiss="" {...props} />;
}

function SheetPortal({ ...props }: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 bg-scrim fixed inset-0 z-50 duration-100 supports-backdrop-filter:backdrop-blur-[var(--veil-blur)]",
        className,
      )}
      {...props}
    />
  );
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  overlayClassName,
  followKeyboard = true,
  ref,
  onEscapeKeyDown,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onPointerDownOutside,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
  overlayClassName?: string;
  /**
   * A bottom sheet ends where the on-screen keyboard begins (`core/ui/viewport/keyboard-lift`,
   * ARCHITECTURE §14.1). Off only for a sheet that places itself (the task's Chat sheet).
   */
  followKeyboard?: boolean;
}) {
  // A fresh overlay and content per opening, overlay first (`modal-opening.ts`).
  const opening = React.useContext(ModalOpening);
  const returnFocus = useLayerReturnFocus(opening, onCloseAutoFocus);
  const contentRef = useKeyboardLift(followKeyboard && side === "bottom", false, ref);
  return (
    <SheetPortal key={opening}>
      <SheetOverlay className={overlayClassName} />
      <SheetPrimitive.Content
        ref={contentRef}
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          // `soft-panel`: Soft draws it in soft.css, by this name, because a panel may carry its own slot.
          "soft-panel soft:data-[side=right]:data-open:slide-in-from-right-24 bg-popover text-popover-foreground data-open:animate-in data-open:fade-in-0 data-[side=bottom]:data-open:slide-in-from-bottom-10 data-[side=left]:data-open:slide-in-from-left-10 data-[side=right]:data-open:slide-in-from-right-10 data-[side=top]:data-open:slide-in-from-top-10 data-closed:animate-out data-closed:fade-out-0 data-[side=bottom]:data-closed:slide-out-to-bottom-10 data-[side=left]:data-closed:slide-out-to-left-10 data-[side=right]:data-closed:slide-out-to-right-10 data-[side=top]:data-closed:slide-out-to-top-10 fixed z-50 flex flex-col gap-4 bg-clip-padding text-sm shadow-lg transition duration-200 ease-in-out data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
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
        <EscapeFromTheStart onEscapeKeyDown={onEscapeKeyDown} />
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-slot="sheet-close" data-dismiss="" asChild>
            <Button variant="ghost" className="absolute top-3 right-3" size="icon-sm">
              <XIcon />
              <span className="sr-only">Close</span>
            </Button>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-(--sheet-p)", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-(--sheet-p)", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-heading text-foreground text-base font-medium", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
