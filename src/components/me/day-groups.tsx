import React from "react";
import dayjs from "dayjs";
import { convertCurrency, getTotalAmount, toTimestamp } from "@/lib/utils";

type DatedRecord = { id?: string; date: string; amount: string };

const FIRST_CUTOFF_LAST_DAY = 15;

const getDayTag = (day: dayjs.Dayjs) => {
  if (day.isSame(dayjs(), "day")) return "Today";
  if (day.isSame(dayjs().subtract(1, "day"), "day")) return "Yesterday";
  return "";
};

// Records without a readable date go last.
const timeOf = (item: DatedRecord) => toTimestamp(item.date) || 0;

const groupByTime = <T extends DatedRecord>(items: T[], getKey: (time: number) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const time = timeOf(item);
    const key = time ? getKey(time) : "";
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups];
};

/** The first day of the cut-off a record falls in: the 1st or the 16th. */
const getCutoffKey = (time: number) => {
  const day = dayjs(time);
  return day.date(day.date() > FIRST_CUTOFF_LAST_DAY ? FIRST_CUTOFF_LAST_DAY + 1 : 1).format("YYYY-MM-DD");
};

/** Lists records under a clear header for each day, newest day first, optionally split by payroll cut-off. */
export default function DayGroups<T extends DatedRecord>({
  items,
  renderItem,
  byCutoff = false,
}: {
  items: T[];
  renderItem: (item: T) => React.ReactNode;
  byCutoff?: boolean;
}) {
  const sorted = [...items].sort((a, b) => timeOf(b) - timeOf(a));

  const renderDays = (records: T[]) =>
    groupByTime(records, (time) => dayjs(time).format("YYYY-MM-DD")).map(([key, dayRecords]) => {
      const day = dayjs(key);
      const tag = key && getDayTag(day);
      return (
        <section key={key}>
          <h3
            className={`sticky z-10 flex items-center gap-2 rounded border-l-4 border-blue-600 bg-blue-50 px-3 py-2 ${
              byCutoff ? "top-12" : "top-0"
            }`}
          >
            <span className='text-lg font-bold'>{key ? day.format("ddd, MMM D, YYYY") : "No date"}</span>
            {tag && <span className='rounded bg-blue-600 px-2 py-0.5 text-xs font-bold text-white'>{tag}</span>}
            <span className='ml-auto font-semibold'>{convertCurrency(getTotalAmount(dayRecords))}</span>
          </h3>
          <ul className='space-y-1 pt-2'>
            {dayRecords.map((item, index) => (
              <li key={item.id || index} className='flex items-center gap-2'>
                <span className='w-20 shrink-0 font-semibold'>
                  {key ? dayjs(timeOf(item)).format("h:mm A") : "--"}
                </span>
                {renderItem(item)}
              </li>
            ))}
          </ul>
        </section>
      );
    });

  if (!byCutoff) return <div className='space-y-4'>{renderDays(sorted)}</div>;

  return (
    <div className='space-y-8'>
      {groupByTime(sorted, getCutoffKey).map(([key, records]) => {
        const start = dayjs(key);
        const isFirst = start.date() === 1;
        const lastDay = isFirst ? FIRST_CUTOFF_LAST_DAY : start.daysInMonth();
        return (
          <section key={key} className='space-y-4'>
            <h2 className='sticky top-0 z-20 flex h-12 items-center gap-3 rounded bg-gray-900 px-3 text-white'>
              <span className='text-lg font-bold'>
                {key ? `${isFirst ? "1st" : "2nd"} cut-off` : "No date"}
              </span>
              {key && <span className='font-semibold'>{`${start.format("MMM D")}–${lastDay}, ${start.year()}`}</span>}
              <span className='ml-auto text-lg font-bold'>{convertCurrency(getTotalAmount(records))}</span>
            </h2>
            {renderDays(records)}
          </section>
        );
      })}
    </div>
  );
}
