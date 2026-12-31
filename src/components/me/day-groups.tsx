import React from "react";
import dayjs from "dayjs";
import { getTotalAmount, toTimestamp } from "@/lib/utils";
import { peso } from "./shared/section";

export type DatedRecord = { id?: string; date: string; amount: string };

const getDayTag = (day: dayjs.Dayjs) => {
  if (day.isSame(dayjs(), "day")) return "Today";
  if (day.isSame(dayjs().subtract(1, "day"), "day")) return "Yesterday";
  return "";
};

// Records without a readable date go last.
const timeOf = (item: DatedRecord) => toTimestamp(item.date) || 0;

/** Groups records by a day.js format of their date, newest first. The group without a date has an empty key. */
export const groupByDate = <T extends DatedRecord>(items: T[], format: string): [string, T[]][] => {
  const groups = new Map<string, T[]>();
  for (const item of [...items].sort((a, b) => timeOf(b) - timeOf(a))) {
    const time = timeOf(item);
    const key = time ? dayjs(time).format(format) : "";
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups];
};

/** The heading of a "YYYY-MM" group. */
export const getMonthTitle = (month: string) => (month ? dayjs(`${month}-01`).format("MMMM YYYY") : "No date");
export const countEntries = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`;

/** Lists records under a clear header for each day, newest day first. `renderItem` returns a list item. */
export default function DayGroups<T extends DatedRecord>({
  items,
  renderItem,
}: {
  items: T[];
  renderItem: (item: T) => React.ReactNode;
}) {
  return (
    <div className='space-y-3'>
      {groupByDate(items, "YYYY-MM-DD").map(([key, records]) => {
        const day = dayjs(key);
        const tag = key && getDayTag(day);
        return (
          <section key={key}>
            <h3 className='flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-lg font-bold text-accent-foreground'>
              {key ? day.format("ddd, MMM D, YYYY") : "No date"}
              {tag && <span className='rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground'>{tag}</span>}
              <span className='ml-auto tabular-nums'>{peso(getTotalAmount(records))}</span>
            </h3>
            <ul className='divide-y px-3'>
              {records.map((item, index) => (
                <React.Fragment key={item.id || index}>{renderItem(item)}</React.Fragment>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
