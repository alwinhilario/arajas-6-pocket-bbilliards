"use client";

import React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SIZES = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-6xl" };

// Only the pop-up on top reacts to Escape, and the page behind stays still while any is open.
const openModals: symbol[] = [];

interface ModalProps {
  title: string;
  description?: React.ReactNode;
  onClose: () => void;
  children?: React.ReactNode;
  /** Buttons that stay visible at the bottom while the content scrolls. */
  footer?: React.ReactNode;
  size?: keyof typeof SIZES;
  /** Turn off for forms, so a stray tap outside does not throw away what was typed. */
  closeOnBackdrop?: boolean;
}

export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  size = "md",
  closeOnBackdrop = true,
}: ModalProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  });

  React.useEffect(() => {
    const id = Symbol("modal");
    const previousFocus = document.activeElement as HTMLElement | null;
    openModals.push(id);
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (openModals[openModals.length - 1] === id) onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openModals.splice(openModals.indexOf(id), 1);
      if (openModals.length === 0) document.body.style.overflow = "";
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3'
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role='dialog'
        aria-modal='true'
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "flex max-h-[calc(100dvh-1.5rem)] w-full flex-col rounded-lg bg-card text-base text-card-foreground shadow-xl outline-none",
          SIZES[size],
        )}
      >
        <div className='flex items-start gap-3 p-5 pb-3'>
          <div className='min-w-0 flex-1'>
            <h2 className='text-xl font-bold'>{title}</h2>
            {description && <div className='pt-0.5 text-muted-foreground'>{description}</div>}
          </div>
          <Button variant='ghost' size='icon-lg' aria-label='Close' className='cursor-pointer' onClick={onClose}>
            <X className='size-5' />
          </Button>
        </div>
        {children && <div className='min-h-0 flex-1 overflow-y-auto px-5 pb-5'>{children}</div>}
        {footer && <div className='flex gap-2 border-t p-4 *:flex-1'>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Asks before something that cannot be undone. Stays open and says so if it fails. */
export function ConfirmModal({
  title,
  children,
  confirmLabel = "Delete",
  onConfirm,
  onClose,
}: {
  title: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => Promise<unknown> | void;
  onClose: () => void;
}) {
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  const confirm = async () => {
    setIsBusy(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (confirmError) {
      console.error(`Unable to finish: ${title}`, confirmError);
      setError("That did not work. Please try again.");
      setIsBusy(false);
    }
  };

  return (
    <Modal
      size='sm'
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button size='xl' variant='outline' className='cursor-pointer' onClick={onClose}>
            Cancel
          </Button>
          <Button
            size='xl'
            variant='danger'
            className='cursor-pointer'
            disabled={isBusy}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      <FormError>{error}</FormError>
    </Modal>
  );
}

export const FormError = ({ children }: { children?: React.ReactNode }) =>
  children ? (
    <p role='alert' className='pt-2 font-semibold text-red-600'>
      {children}
    </p>
  ) : null;

export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className='space-y-1'>
    <div className='font-semibold'>{label}</div>
    {children}
  </div>
);

export const FormButtons = ({
  onSave,
  onClose,
  isSaving = false,
  saveLabel = "Save",
}: {
  onSave: () => void;
  onClose: () => void;
  isSaving?: boolean;
  saveLabel?: string;
}) => (
  <>
    <Button size='xl' variant='outline' className='cursor-pointer' onClick={onClose}>
      Cancel
    </Button>
    <Button size='xl' className='cursor-pointer' disabled={isSaving} onClick={onSave}>
      {saveLabel}
    </Button>
  </>
);
