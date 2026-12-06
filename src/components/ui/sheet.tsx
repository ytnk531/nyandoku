import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useState, type ReactNode } from "react";
import { useBackToClose } from "../../back-close.ts";
import { cn } from "../../lib/utils.ts";

type SheetProps = {
  /** Escape and the close buttons inside call this. */
  onClose: () => void;
  children: ReactNode;
  /** The panel. Defaults to the bottom sheet (centered from sm up) used across the game. */
  className?: string;
  /** The dimmed layer that also lays the panel out. */
  overlayClassName?: string;
  "data-testid"?: string;
  [data: `data-${string}`]: string | undefined;
};

/**
 * A modal sheet over the current screen. Built on Radix Dialog, so focus moves into it and
 * stays there, Escape closes it, the screen behind is hidden from screen readers, and focus
 * returns to where it was. The phone's back gesture closes it too (see back-close.ts). A tap on the dimmed area does not close it (first-run guides
 * would vanish on a stray tap). Give it exactly one SheetTitle.
 */
export function Sheet({ onClose, children, className, overlayClassName, ...rest }: SheetProps) {
  // Sheets open from state, not from a Radix Trigger, so remember the opener ourselves.
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useBackToClose(onClose);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn("fixed inset-0 z-50 flex items-end justify-center bg-[#3d302c]/35 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:items-center", overlayClassName)}>
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // In the tab order: on a short screen the sheet scrolls, and keyboard players scroll it with the arrow keys.
            tabIndex={0}
            onPointerDownOutside={(event) => event.preventDefault()}
            onInteractOutside={(event) => event.preventDefault()}
            // Focus the sheet itself, not its first button: screen readers start at the title,
            // and no focus ring lands on スキップ the moment the sheet appears.
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
            }}
            className={cn("max-h-full w-full max-w-md overflow-y-auto rounded-[28px] bg-[#fff7f4] p-4 shadow-[0_16px_40px_rgba(61,48,44,0.18)] focus:outline-none focus-visible:ring-3 focus-visible:ring-[#e07a5f]", className)}
            {...rest}
          >
            {children}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const SheetTitle = DialogPrimitive.Title;
