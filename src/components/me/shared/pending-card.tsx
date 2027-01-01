"use client";

import React from "react";
import dayjs from "dayjs";
import { CircleAlert } from "lucide-react";
import storage, { onStorageChange } from "@/lib/localforage";
import { cn, getTotalAmount, parseAmount, toTimestamp } from "@/lib/utils";
import { isTableEntry } from "../not-paid-list";
import type { TOtherOrdersOpts, TUtangList } from "../tables/types";
import { peso } from "./section";

/** The earliest date among the entries, or 0 when none can be read. */
const getOldest = (entries: { date: string }[]) => {
  const times = entries.map((entry) => toTimestamp(entry.date)).filter((time) => time > 0);
  return times.length > 0 ? Math.min(...times) : 0;
};

const formatAge = (time: number) => {
  const days = Math.max(0, dayjs().startOf("day").diff(dayjs(time).startOf("day"), "day"));
  return days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"}`;
};

/** The three people who owe the most. Orders without a name are left out. */
const getTopDebtors = (orders: TOtherOrdersOpts) => {
  const people = new Map<string, TOtherOrdersOpts>();
  for (const order of orders) {
    const key = (order.name || "").trim().toLowerCase();
    if (key && key !== "no name") people.set(key, [...(people.get(key) || []), order]);
  }
  return [...people.values()]
    .map((entries) => ({ name: entries[0].name.trim(), total: getTotalAmount(entries), oldest: getOldest(entries) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);
};

const summarize = (unpaid: TOtherOrdersOpts, utang: TUtangList) => {
  const plasada = unpaid.filter((item) => item.is_plasada);
  const tables = unpaid.filter((item) => !item.is_plasada && isTableEntry(item));
  const people = unpaid.filter((item) => !item.is_plasada && !isTableEntry(item));
  const top = getTopDebtors(people);
  return {
    count: unpaid.length,
    total: getTotalAmount(unpaid),
    groups: [
      { label: "Tables", total: getTotalAmount(tables) },
      { label: "Plasada", total: getTotalAmount(plasada) },
    ].filter((group) => group.total > 0),
    top,
    /** What everyone outside the top three owes, with the orders that have no name. */
    others: getTotalAmount(people) - top.reduce((total, person) => total + person.total, 0),
    utang: getTotalAmount(utang),
  };
};

/** Everything that is still unpaid, kept up to date. */
export const usePending = () => {
  const [pending, setPending] = React.useState(() => summarize([], []));

  React.useEffect(() => {
    const load = async () => {
      const payments = await storage.getItem<TOtherOrdersOpts>("pending_payment");
      const utang = await storage.getItem<TUtangList>("utang_list");
      setPending(
        summarize(
          (Array.isArray(payments) ? payments : []).filter((item) => item?.amount && !item.mop?.trim()),
          (Array.isArray(utang) ? utang : []).filter((item) => item && !item.paidAt && parseAmount(item.amount) > 0),
        ),
      );
    };
    void load();
    return onStorageChange(["pending_payment", "utang_list"], () => void load());
  }, []);

  return pending;
};

/** Leaves out ".00", so a name, its age and its amount fit on one line. */
const shortPeso = (amount: number) => peso(amount).replace(/\.00$/, "");

/** One line in landscape: label on the left, value on the right. In the narrow portrait menu the value goes below. */
const Row = ({ label, age, value }: { label: string; age?: string; value: string }) => (
  <span className='block lg:flex lg:items-baseline lg:justify-between lg:gap-2'>
    {/* Only the name is cut when it is long; its age and the amount always show. */}
    <span className='flex min-w-0 items-baseline justify-center gap-1 lg:justify-start'>
      <span className='truncate capitalize'>{label}</span>
      {age && <span className='shrink-0 text-[0.6rem] text-muted-foreground lg:text-[0.7rem]'>{age}</span>}
    </span>
    <span className='block shrink-0 font-semibold tabular-nums'>{value}</span>
  </span>
);

/** Every part of the card has the same padding. */
const Part = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <span className={cn("block px-1 py-1 lg:px-3 lg:py-1.5", className)}>{children}</span>
);

/** What the Pending button of the menu shows while anything is unpaid. */
export default function PendingCard({ label, pending }: { label: string; pending: ReturnType<typeof usePending> }) {
  return (
    <>
      <span className='relative isolate flex flex-col items-center gap-0.5 overflow-hidden bg-linear-to-r from-amber-600 to-amber-500 py-1.5 lg:h-10 lg:flex-row lg:gap-3 lg:px-3 lg:py-0'>
        {/* The same shine as Tournament, sliding across behind the text. */}
        <span
          aria-hidden
          className='absolute inset-y-0 left-0 -z-10 w-1/3 animate-shine bg-linear-to-r from-transparent via-[#fff6b8]/50 to-transparent motion-reduce:hidden'
        />
        <CircleAlert className='size-5 shrink-0' />
        {label}
        <span
          aria-label={`${pending.count} unpaid`}
          className='absolute top-1 right-1 rounded-full bg-amber-950 px-1.5 text-[0.65rem] leading-4 font-semibold text-white tabular-nums lg:static lg:ml-auto lg:px-2 lg:text-xs lg:leading-5'
        >
          {pending.count}
        </span>
      </span>
      <span className='block divide-y text-center text-[0.65rem] leading-4 font-normal text-foreground lg:text-left lg:text-sm lg:leading-5'>
        <Part>
          <span className='block text-[0.7rem] font-bold tracking-tighter text-red-700 tabular-nums lg:text-xl lg:leading-6 lg:tracking-normal'>
            {peso(pending.total)}
          </span>
        </Part>
        {(pending.top.length > 0 || pending.others >= 0.01) && (
          <Part>
            {pending.top.map(({ name, total, oldest }) => (
              <Row
                key={name}
                label={name}
                age={oldest > 0 ? formatAge(oldest).replace(/ days?$/, "d") : undefined}
                value={shortPeso(total)}
              />
            ))}
            {pending.others >= 0.01 && <Row label='...Others' value={shortPeso(pending.others)} />}
          </Part>
        )}
        {(pending.groups.length > 0 || pending.utang > 0) && (
          <Part className={pending.utang > 0 ? undefined : "hidden lg:block"}>
            {/* The portrait menu is too narrow for these. */}
            <span className='hidden lg:block'>
              {pending.groups.map((group) => (
                <Row key={group.label} label={group.label} value={shortPeso(group.total)} />
              ))}
            </span>
            {/* Counted separately: it is not in the total at the top. */}
            {pending.utang > 0 && <Row label='Utang' value={shortPeso(pending.utang)} />}
          </Part>
        )}
      </span>
    </>
  );
}
