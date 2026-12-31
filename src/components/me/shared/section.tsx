import React from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn, convertCurrency } from "@/lib/utils";

export const peso = (amount: number) => convertCurrency(amount, false);

/** A titled block of the page, with its total and its main button in the same place everywhere. */
export function Section({
  title,
  description,
  total,
  action,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  total?: number;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Card role='region' aria-label={title} className='gap-3 p-4 text-base'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        <div className='min-w-0 flex-1'>
          <h2 className='text-lg font-bold'>{title}</h2>
          {description && <p className='text-sm text-muted-foreground'>{description}</p>}
        </div>
        {total !== undefined && <div className='text-xl font-bold tabular-nums'>{peso(total)}</div>}
        {action}
      </div>
      {children}
    </Card>
  );
}

export const AddButton = ({ label = "Add", onClick, ...props }: { label?: string; onClick: () => void; "aria-label"?: string }) => (
  <Button size='xl' className='cursor-pointer px-4 font-semibold' onClick={onClick} {...props}>
    <Plus className='size-5' />
    {label}
  </Button>
);

export const EmptyState = ({ children }: { children: React.ReactNode }) => (
  <div className='rounded-lg border border-dashed py-6 text-center text-muted-foreground'>{children}</div>
);

export const SearchInput = ({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) => (
  <div className='relative w-56'>
    <Search className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
    <Input
      type='search'
      className='h-11 pl-9'
      placeholder={label}
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </div>
);

export function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role='tablist' className='inline-flex rounded-lg bg-muted p-1'>
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          role='tab'
          aria-selected={option.value === value}
          className={cn("h-10 cursor-pointer rounded-md px-4 text-base font-semibold text-muted-foreground", {
            "bg-card text-foreground shadow-sm": option.value === value,
          })}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One record. Every list uses it, so the time, amount and buttons are always in the same place. */
export function RecordRow({
  when,
  title,
  detail,
  amount,
  payment,
  actions,
  onEdit,
  onDelete,
}: {
  when?: React.ReactNode;
  title: React.ReactNode;
  detail?: React.ReactNode;
  amount?: number;
  payment?: React.ReactNode;
  actions?: React.ReactNode;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <li className='flex items-center gap-3 py-2'>
      {when !== undefined && <span className='w-20 shrink-0 text-sm text-muted-foreground'>{when}</span>}
      <div className='min-w-0 flex-1'>
        <div className='font-semibold break-words'>{title}</div>
        {detail && <div className='text-sm break-words text-muted-foreground'>{detail}</div>}
      </div>
      {payment}
      {amount !== undefined && (
        <span className='min-w-24 shrink-0 text-right font-bold tabular-nums'>{peso(amount)}</span>
      )}
      {(actions || onEdit || onDelete) && (
        <div className='flex shrink-0 gap-2'>
          {actions}
          {onEdit && (
            <Button variant='outline' size='icon-xl' className='cursor-pointer' aria-label='Edit' onClick={onEdit}>
              <Pencil />
            </Button>
          )}
          {onDelete && (
            <Button
              variant='destructive'
              size='icon-xl'
              className='cursor-pointer'
              aria-label='Delete'
              onClick={onDelete}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

export const RecordList = ({ children }: { children: React.ReactNode }) => (
  <ul className='divide-y border-t'>{children}</ul>
);

/** Joins the parts of a record's second line, leaving out the empty ones. */
export const joinDetails = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");
