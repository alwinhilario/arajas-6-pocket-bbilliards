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
        <div key={group} className='border-b py-1.5 first:pt-0 lg:border-0 lg:py-1'>
          <h2 className='hidden px-3 pb-0.5 text-xs font-semibold text-muted-foreground lg:block'>{group}</h2>
          {pages.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type='button'
              aria-current={page === id ? "page" : undefined}
              className={cn(ITEM_CLASS, "hover:bg-muted", {
                "bg-primary font-semibold text-primary-foreground hover:bg-primary": page === id,
              })}
              onClick={() => onNavigate(id)}
            >
              <Icon className='size-5 shrink-0' />
              {label}
              {id === "pending" && pendingCount > 0 && (
                <span
                  aria-label={`${pendingCount} unpaid`}
                  className='absolute top-0 right-0 rounded-full bg-amber-400 px-1 text-[0.65rem] leading-4 lg:text-xs lg:leading-normal font-bold text-amber-950 lg:static lg:ml-auto lg:px-2'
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
