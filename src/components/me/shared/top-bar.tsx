"use client";

import React from "react";
import dayjs from "dayjs";
import { ChevronRight } from "lucide-react";
import { mergeTableOptions } from "@/app/constants";
import { SESSION_CONTEXT } from "@/app/provider";
import storage, { onStorageChange } from "@/lib/localforage";
import { cn } from "@/lib/utils";
import { DailyRemarks, type DailyRevenueData } from "../daily-revenue";
import { formatRemaining, getTableStatus, STATUS_CLASSES } from "../tables/table-status";
import type { TTableOpts } from "../tables/types";
import { DailyReceipt, getIncome } from "./daily-totals";
import { Modal } from "./modal";
import { peso } from "./section";

const subscribeToNothing = () => () => {};

/** Tables run out at different times; counting every blink from the same moment keeps the badges in step. */
const blinkTogether = (badge: HTMLElement | null) => {
  if (!badge) return;
  const sync = () => {
    for (const animation of badge.getAnimations()) {
      if (animation instanceof CSSAnimation) animation.startTime = 0;
    }
  };
  badge.addEventListener("animationstart", sync);
  return () => badge.removeEventListener("animationstart", sync);
};

/** Tables in use, the one that ends first in front. */
function RunningTables({ onOpen }: { onOpen: () => void }) {
  const [now, setNow] = React.useState(0);
  const [tables, setTables] = React.useState<TTableOpts>([]);

  React.useEffect(() => {
    const load = async () => setTables(mergeTableOptions(await storage.getItem<TTableOpts>("tables")));
    void load();
    return onStorageChange("tables", () => void load());
  }, []);

  React.useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  if (!now) return null;

  const running = tables
    .filter((table) => table?.value !== "table_7" && (table?.in || table?.out))
    .map((table) => ({ table, ...getTableStatus(table, now) }))
    .sort((a, b) => a.remainingMs - b.remainingMs);
  if (running.length === 0) return null;

  return (
    <div className='flex flex-wrap gap-1.5' aria-label='Tables in use'>
      {running.map(({ table, status, remainingMs }) => (
        <button
          key={table.value}
          type='button'
          ref={blinkTogether}
          className={cn(
            "cursor-pointer rounded-md border px-2.5 py-1 text-sm",
            STATUS_CLASSES[status],
            status === "over" && "animate-times-up motion-reduce:animate-none",
          )}
          onClick={onOpen}
        >
          <b>{table.label}</b> <span className='tabular-nums'>{formatRemaining(status, remainingMs)}</span>
        </button>
      ))}
    </div>
  );
}

export default function TopBar({
  title,
  revenue,
  onOpenTables,
}: {
  title: string;
  revenue: DailyRevenueData;
  onOpenTables: () => void;
}) {
  const { value } = React.useContext(SESSION_CONTEXT);
  const [isRevenueOpen, setIsRevenueOpen] = React.useState(false);
  // The date is only known in the browser, not when the page is built.
  const isMounted = React.useSyncExternalStore(subscribeToNothing, () => true, () => false);

  return (
    // The iPad blurs the strip right under its status bar, so the top padding keeps the content below it.
    <header className='sticky top-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-4 pt-10 pb-2'>
      <div className='min-w-0'>
        <h1 className='text-xl font-bold'>{title}</h1>
        <p className='text-sm text-muted-foreground'>
          {isMounted ? dayjs(value.date.date_from).format("dddd, MMMM D") : "\u00a0"}
        </p>
      </div>
      <button
        type='button'
        className='ml-auto flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-green-600 px-4 font-bold text-white hover:bg-green-700'
        onClick={() => setIsRevenueOpen(true)}
      >
        Today&apos;s income
        <b className='text-lg tabular-nums'>{peso(getIncome(revenue.totals))}</b>
        <ChevronRight className='size-4' />
      </button>
      <div className='w-full empty:hidden'>
        <RunningTables onOpen={onOpenTables} />
      </div>

      {isRevenueOpen && (
        <Modal
          size='sm'
          title="Today's Revenue"
          description={`${dayjs(value.date.date_from).format("MMM D, h A")} to ${dayjs(value.date.date_to).format("MMM D, h A")}`}
          onClose={() => setIsRevenueOpen(false)}
        >
          <DailyReceipt totals={revenue.totals} />
          <DailyRemarks remarks={revenue.remarks} />
        </Modal>
      )}
    </header>
  );
}
