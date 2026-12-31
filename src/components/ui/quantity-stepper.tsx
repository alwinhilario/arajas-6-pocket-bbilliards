"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type QuantityStepperProps = {
  value?: string;
  onChange: (quantity: string) => void;
  disabled?: boolean;
  className?: string;
};

export function QuantityStepper({ value, onChange, disabled = false, className }: QuantityStepperProps) {
  const parsed = Number.parseFloat(value || "1");
  const quantity = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;

  return (
    <div
      role='group'
      aria-label='Quantity'
      className={cn("inline-flex h-[44px] shrink-0 items-center rounded-md border bg-card border-input", className)}
    >
      <Button
        type='button'
        variant='ghost'
        aria-label='Decrease quantity'
        className='h-full w-10 shrink-0 cursor-pointer px-0 touch-manipulation'
        disabled={disabled || quantity <= 1}
        onClick={() => onChange(String(Math.max(1, quantity - 1)))}
      >
        <MinusIcon className='size-4' />
      </Button>
      <span aria-live='polite' className='min-w-6 flex-1 select-none text-center text-base font-bold tabular-nums'>
        {quantity}
      </span>
      <Button
        type='button'
        variant='ghost'
        aria-label='Increase quantity'
        className='h-full w-10 shrink-0 cursor-pointer px-0 touch-manipulation'
        disabled={disabled}
        onClick={() => onChange(String(quantity + 1))}
      >
        <PlusIcon className='size-4' />
      </Button>
    </div>
  );
}
