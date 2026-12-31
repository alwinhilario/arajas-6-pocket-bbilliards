import React from "react";
import storage, { onStorageChange } from "@/lib/localforage";
import { filterObject, getTotalAmount } from "@/lib/utils";
import { SESSION_CONTEXT } from "@/app/provider";
import { TLockerList, TOtherOrdersOpts, TOutList, TTableOpts } from "./tables/types";
import { flattenLockerPayments, LOCKER_STORAGE_KEY, type TLockerPaymentRecord } from "@/lib/locker-utils";
import { withRevenueDate } from "@/lib/table-pending";
import { DailyBreakdown, type DailyTotals } from "./shared/daily-totals";
import { Section } from "./shared/section";
import dayjs from "dayjs";
import isBetween from "dayjs/plugin/isBetween";
dayjs.extend(isBetween);

const REFRESH_INTERVAL = 10_000;
const DAILY_STORAGE_KEYS = [
  "other_orders",
  "out_list",
  "all_tables_list",
  "pending_payment",
  "plasada_list",
  "remarks_list",
  LOCKER_STORAGE_KEY,
];

export interface DailyRevenueData {
  totals: DailyTotals;
  remarks: TOutList;
}

/** Today's money, kept up to date while the app is open. */
export function useDailyRevenue(): DailyRevenueData {
  const [orders, setOrders] = React.useState<TOtherOrdersOpts>([]);
  const [expenses, setExpenses] = React.useState<TOutList>([]);
  const [tableHistory, setTableHistory] = React.useState<TTableOpts>([]);
  const [pendingPayment, setPendingPayment] = React.useState<TOtherOrdersOpts>([]);
  const [plasada, setPlasada] = React.useState<TOutList>([]);
  const [remarks, setRemarks] = React.useState<TOutList>([]);
  const [lockerPayments, setLockerPayments] = React.useState<TLockerPaymentRecord[]>([]);
  const { value } = React.useContext(SESSION_CONTEXT);

  React.useEffect(() => {
    let isStale = false;
    const load = async () => {
      const [orders, expenses, tableHistory, pendingPayment, plasada, remarks, lockers] = (await Promise.all(
        DAILY_STORAGE_KEYS.map((key) => storage.getItem(key)),
      )) as [
        TOtherOrdersOpts,
        TOutList,
        TTableOpts,
        TOtherOrdersOpts,
        TOutList,
        TOutList,
        TLockerList | null,
      ];
      if (isStale) return;

      setRemarks(
        filterObject({
          object: remarks,
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "date",
        }),
      );
      setOrders(
        filterObject({
          object: orders,
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "date",
        }),
      );
      setExpenses(
        filterObject({
          object: expenses?.filter((x) => !x?.is_all),
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "date",
        }),
      );
      setTableHistory(
        filterObject({
          object: tableHistory?.filter((item) => item.status === "Timed out"),
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "in",
        }),
      );
      setPendingPayment(
        filterObject({
          object: withRevenueDate(
            (Array.isArray(pendingPayment) ? pendingPayment : []).filter(
              (item) => !item?.mop || item.mop.trim().length === 0,
            ),
            tableHistory,
          ),
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "revenue_date",
        }),
      );
      setPlasada(
        filterObject({
          object: plasada,
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "date",
        }),
      );
      setLockerPayments(
        filterObject({
          object: flattenLockerPayments(lockers || []),
          filter_from: value?.date?.date_from,
          filter_to: value?.date?.date_to,
          propertyName: "date",
        }),
      );
    };

    void load();
    const unsubscribe = onStorageChange(DAILY_STORAGE_KEYS, () => void load());
    // Changes made in another tab do not send an event here.
    const t = setInterval(() => void load(), REFRESH_INTERVAL);

    return () => {
      isStale = true;
      unsubscribe();
      clearInterval(t);
    };
  }, [value?.date?.date_from, value?.date?.date_to]);

  return {
    totals: {
      tables: getTotalAmount(tableHistory),
      orders: getTotalAmount(orders),
      plasada: getTotalAmount(plasada),
      locker: getTotalAmount(lockerPayments),
      pending: getTotalAmount(pendingPayment),
      expenses: getTotalAmount(expenses),
    },
    remarks: (remarks || []).filter((item) => item?.label || item?.remarks),
  };
}

export function DailyRemarks({ remarks }: { remarks: TOutList }) {
  if (remarks.length === 0) return null;
  return (
    <div className='border-t pt-3'>
      <h3 className='font-bold'>Remarks</h3>
      <ul>
        {remarks.map((item, index) => (
          <li key={item.id || index} className='flex gap-3 py-1'>
            <span className='w-32 shrink-0 font-semibold uppercase'>{item.label}</span>
            <span>{item.remarks}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function DailyRevenue({ data }: { data: DailyRevenueData }) {
  return (
    <Section title="Today's Revenue" description='11 AM to 11 AM'>
      <DailyBreakdown totals={data.totals} />
      <DailyRemarks remarks={data.remarks} />
    </Section>
  );
}
