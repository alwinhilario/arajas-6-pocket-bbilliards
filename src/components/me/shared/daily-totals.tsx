import React from "react";
import { cn } from "@/lib/utils";
import { peso } from "./section";

export interface DailyTotals {
  tables: number;
  orders: number;
  plasada: number;
  locker: number;
  pending: number;
  expenses: number;
}

export const getGross = (totals: DailyTotals) => totals.tables + totals.orders + totals.plasada + totals.locker;
export const getIncome = (totals: DailyTotals) => getGross(totals) - totals.pending - totals.expenses;

export function TotalLine({
  label,
  amount,
  kind = "add",
}: {
  label: string;
  amount: number;
  kind?: "add" | "subtract" | "total";
}) {
  return (
    <div className={cn("flex justify-between gap-3 py-1", { "border-t pt-2 font-bold": kind === "total" })}>
      <span>{label}</span>
      <span className={cn("tabular-nums", { "text-red-700": kind === "subtract" && amount > 0 })}>
        {kind === "subtract" && amount > 0 && "−"}
        {peso(amount)}
      </span>
    </div>
  );
}

/** How a day's income is made up: what came in, less what is unpaid or was spent. */
export function DailyBreakdown({ totals }: { totals: DailyTotals }) {
  return (
    <div className='grid gap-x-10 gap-y-2 md:grid-cols-2'>
      <div>
        <TotalLine label='Tables' amount={totals.tables} />
        <TotalLine label='Orders' amount={totals.orders} />
        <TotalLine label='Plasada' amount={totals.plasada} />
        <TotalLine label='Locker' amount={totals.locker} />
        <TotalLine kind='total' label='Total sales' amount={getGross(totals)} />
      </div>
      <div>
        <TotalLine kind='subtract' label='Not yet paid' amount={totals.pending} />
        <TotalLine kind='subtract' label='Expenses' amount={totals.expenses} />
        <div className='mt-2 rounded-lg bg-accent p-3 text-accent-foreground'>
          <div className='font-semibold'>Income</div>
          <div className='text-3xl font-bold tabular-nums'>{peso(getIncome(totals))}</div>
        </div>
      </div>
    </div>
  );
}

/** The same sums as DailyBreakdown in one narrow column, with the income first. */
export function DailyReceipt({ totals }: { totals: DailyTotals }) {
  return (
    <div className='space-y-3 text-base'>
      <div className='rounded-lg bg-green-700 px-4 py-5 text-center text-white'>
        <div className='font-semibold'>Income</div>
        <div className='text-4xl font-bold tabular-nums'>{peso(getIncome(totals))}</div>
      </div>
      <section aria-label='Sales' className='rounded-lg border px-4 py-2'>
        <TotalLine label='Tables' amount={totals.tables} />
        <TotalLine label='Orders' amount={totals.orders} />
        <TotalLine label='Plasada' amount={totals.plasada} />
        <TotalLine label='Locker' amount={totals.locker} />
        <TotalLine kind='total' label='Total sales' amount={getGross(totals)} />
      </section>
      <section aria-label='Taken off' className='rounded-lg border px-4 py-2'>
        <TotalLine kind='subtract' label='Not yet paid' amount={totals.pending} />
        <TotalLine kind='subtract' label='Expenses' amount={totals.expenses} />
      </section>
    </div>
  );
}
