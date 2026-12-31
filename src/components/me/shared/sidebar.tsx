"use client";

import React from "react";
import { Download } from "lucide-react";
import { NAVIGATION, type PageId } from "@/app/navigation";
import storage, { onStorageChange } from "@/lib/localforage";
import { cn } from "@/lib/utils";
import type { TOtherOrdersOpts } from "../tables/types";
import Version from "../version";

const usePendingCount = () => {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    const load = async () => {
      const payments = await storage.getItem<TOtherOrdersOpts>("pending_payment");
      setCount((Array.isArray(payments) ? payments : []).filter((item) => item?.amount && !item.mop?.trim()).length);
    };
    void load();
    return onStorageChange("pending_payment", () => void load());
  }, []);

  return count;
};

const ITEM_CLASS =
  "relative flex w-full cursor-pointer flex-col items-center gap-0.5 rounded-md px-0 py-1.5 text-xs font-medium lg:h-10 lg:flex-row lg:gap-3 lg:px-3 lg:py-0 lg:text-base";

/** Pages with their own color, so staff can find them quickly. The rest use the dark accent. */
const PAGE_COLORS: Partial<Record<PageId, string>> = {
  expenses: "from-red-600 to-red-400",
  pending: "from-amber-600 to-amber-400",
  bale: "from-orange-600 to-orange-400",
  utang: "from-violet-600 to-violet-400",
  revenue: "from-green-600 to-green-400",
  // Bright gold with a shine across it. The darker shadow keeps the white text readable.
  tournament:
    "bg-[linear-gradient(105deg,#e6b000_0%,#f7c800_40%,#ffd700_68%,#fff6b8_82%,#ffd700_94%)] text-shadow-[0_1px_2px_#6b4700,0_0_3px_#8a5f00]",
};

/** The menu: icons with small names in portrait, full names in landscape. */
export default function Sidebar({
  page,
  onNavigate,
  onExport,
}: {
  page: PageId;
  onNavigate: (page: PageId) => void;
  onExport: () => void;
}) {
  const pendingCount = usePendingCount();

  return (
    <nav
      aria-label='Main menu'
      className='sticky top-0 flex h-dvh w-[5.75rem] shrink-0 flex-col overflow-y-auto border-r bg-card p-1.5 lg:w-52 lg:p-3'
    >
      {NAVIGATION.map(({ group, pages }) => (
        <div
          key={pages[0].id}
          className={cn("space-y-1 border-b py-1.5 first:pt-0 lg:border-b-0 lg:py-1", {
            "lg:mt-1 lg:border-t lg:pt-2 lg:first:mt-0 lg:first:border-t-0 lg:first:pt-0": !group,
          })}
        >
          {group && (
            <h2 className='hidden px-3 pb-0.5 text-xs font-semibold text-muted-foreground lg:block'>{group}</h2>
          )}
          {pages.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type='button'
              aria-current={page === id ? "page" : undefined}
              className={cn(
                ITEM_CLASS,
                PAGE_COLORS[id]
                  ? ["bg-linear-to-r font-bold text-white text-shadow-sm hover:brightness-105", PAGE_COLORS[id]]
                  : page === id
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "hover:bg-muted",
                // A colored page looks the same open or not, so the open one gets an outline.
                PAGE_COLORS[id] && page === id && "z-10 ring-2 ring-foreground ring-offset-2 ring-offset-card",
              )}
              onClick={() => onNavigate(id)}
            >
              <Icon className='size-5 shrink-0' />
              {label}
              {id === "pending" && pendingCount > 0 && (
                <span
                  aria-label={`${pendingCount} unpaid`}
                  className='absolute top-0 right-0 rounded-full bg-amber-950 px-1 text-[0.65rem] leading-4 lg:text-xs lg:leading-normal font-bold text-amber-50 lg:static lg:ml-auto lg:px-2'
                >
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>
      ))}
      <div className='mt-auto pt-2'>
        <button type='button' className={cn(ITEM_CLASS, "text-muted-foreground hover:bg-muted")} onClick={onExport}>
          <Download className='size-5 shrink-0' />
          Export
        </button>
        <Version />
      </div>
    </nav>
  );
}
