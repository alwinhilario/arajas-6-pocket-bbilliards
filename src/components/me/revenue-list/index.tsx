import React from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import storage, { onStorageChange } from "@/lib/localforage";
import { TLockerList, TOtherOrdersOpts, TOutList, TTableOpts } from "../tables/types";
import { createDateFilter, getTotalAmount } from "@/lib/utils";
import { flattenLockerPayments, LOCKER_STORAGE_KEY, type TLockerPaymentRecord } from "@/lib/locker-utils";
import { DAILY_RESET_HOUR } from "@/app/provider";
import { withRevenueDate } from "@/lib/table-pending";
import dayjs from "dayjs";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getGross, getIncome } from "../shared/daily-totals";
import { Modal } from "../shared/modal";
import { EmptyState, peso, Section } from "../shared/section";
import DailyReport, { type DayRecords } from "./details";

const readStorageList = async <T,>(key: string): Promise<T[]> => {
  const value = await storage.getItem<unknown>(key);
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    console.error(`Expected local storage key "${key}" to contain a list.`);
    return [];
  }
  return value.filter((item) => item !== null && typeof item === "object") as T[];
};

const EMPTY_DAY: DayRecords = {
  orders: [],
  expenses: [],
  remarks: [],
  plasada: [],
  tableHistory: [],
  pendingPayment: [],
  lockerPayments: [],
};

export default function RevenueList() {
  const [orders, setOrders] = React.useState<TOtherOrdersOpts>([]);
  const [expenses, setExpenses] = React.useState<TOutList>([]);
  const [tableHistory, setTableHistory] = React.useState<TTableOpts>([]);
  const [pendingPayment, setPendingPayment] = React.useState<TOtherOrdersOpts>([]);
  const [plasada, setPlasada] = React.useState<TOutList>([]);
  const [remarks, setRemarks] = React.useState<TOutList>([]);
  const [lockerPayments, setLockerPayments] = React.useState<TLockerPaymentRecord[]>([]);

  const dateArray = React.useMemo(() => {
    const from = dayjs("July 15, 2026");
    const to = dayjs();
    const arr = [];
    let currentDate = from;

    while (currentDate.isBefore(to) || currentDate.isSame(to, "day")) {
      arr.push({
        dateStringFrom: currentDate.set("hour", DAILY_RESET_HOUR).set("minute", 0).set("second", 0),
        dateStringFrom2: currentDate
          .set("hour", DAILY_RESET_HOUR)
          .set("minute", 0)
          .set("second", 0)
          .format("MMM DD, YYYY hh:mm A"),
        dateStringTo: currentDate
          .add(1, "day")
          .set("hour", DAILY_RESET_HOUR)
          .set("minute", 0)
          .set("second", 0),
        dateStringto2: currentDate
          .add(1, "day")
          .set("hour", DAILY_RESET_HOUR)
          .set("minute", 0)
          .set("second", 0)
          .format("MMM DD, YYYY hh:mm A"),
        raw: currentDate,
      });

      currentDate = currentDate.add(1, "day");
    }
    return arr;
  }, []);

  const dateArrayMemo = React.useMemo(() => {
    const getRemarks = createDateFilter(remarks, "date");
    const getOrders = createDateFilter(orders, "date");
    const getExpenses = createDateFilter(
      expenses.filter((expense) => !expense?.is_all),
      "date",
    );
    const getTableHistory = createDateFilter(
      tableHistory.filter((record) => record.status === "Timed out"),
      "in",
    );
    const getPendingPayment = createDateFilter(
      withRevenueDate(
        pendingPayment.filter((payment) => !payment?.mop || payment.mop.trim().length === 0),
        tableHistory,
      ),
      "revenue_date",
    );
    const getPlasada = createDateFilter(plasada, "date");
    const getLockerPayments = createDateFilter(lockerPayments, "date");

    return dateArray
      ?.map((item) => ({
        ...item,
        items: {
          remarks: getRemarks(item.dateStringFrom, item.dateStringTo),
          orders: getOrders(item.dateStringFrom, item.dateStringTo),
          expenses: getExpenses(item.dateStringFrom, item.dateStringTo),
          tableHistory: getTableHistory(item.dateStringFrom, item.dateStringTo),
          pendingPayment: getPendingPayment(item.dateStringFrom, item.dateStringTo),
          plasada: getPlasada(item.dateStringFrom, item.dateStringTo),
          lockerPayments: getLockerPayments(item.dateStringFrom, item.dateStringTo),
        },
      }))
      ?.filter(
        (x) =>
          x?.items?.remarks?.length > 0 ||
          x?.items?.orders?.length > 0 ||
          x?.items?.expenses?.length > 0 ||
          x?.items?.tableHistory?.length > 0 ||
          x?.items?.pendingPayment?.length > 0 ||
          x?.items?.plasada?.length > 0 ||
          x?.items?.lockerPayments?.length > 0,
      )
      ?.sort((a, b) => b.dateStringFrom.valueOf() - a.dateStringFrom.valueOf());
  }, [dateArray, expenses, lockerPayments, orders, pendingPayment, plasada, remarks, tableHistory]);

  React.useEffect(() => {
    const load = async () => {
      const [orders, expenses, tableHistory, pendingPayment, plasada, remarks, lockers] = await Promise.all([
        readStorageList<TOtherOrdersOpts[number]>("other_orders"),
        readStorageList<TOutList[number]>("out_list"),
        readStorageList<TTableOpts[number]>("all_tables_list"),
        readStorageList<TOtherOrdersOpts[number]>("pending_payment"),
        readStorageList<TOutList[number]>("plasada_list"),
        readStorageList<TOutList[number]>("remarks_list"),
        readStorageList<TLockerList[number]>(LOCKER_STORAGE_KEY),
      ]);

      setRemarks(remarks);
      setOrders(orders);
      setExpenses(expenses?.filter((x) => !x?.is_all));
      setTableHistory(tableHistory);
      setPendingPayment(pendingPayment);
      setPlasada(plasada);
      setLockerPayments(flattenLockerPayments(lockers));
    };

    load();
    return onStorageChange(
      [
        "other_orders",
        "out_list",
        "all_tables_list",
        "pending_payment",
        "plasada_list",
        "remarks_list",
        LOCKER_STORAGE_KEY,
      ],
      () => {
        load();
      },
    );
  }, []);

  const [viewDay, setViewDay] = React.useState<dayjs.Dayjs | null>(null);
  // Read from the live list so an edit shows at once. A day whose last record was deleted has no row left.
  const viewRecords = dateArrayMemo.find((day) => viewDay && day.dateStringFrom.isSame(viewDay))?.items ?? EMPTY_DAY;

  const months = [...new Set(dateArrayMemo.map((day) => day.dateStringFrom.format("YYYY-MM")))];
  const [selectedMonth, setSelectedMonth] = React.useState("");
  const monthIndex = Math.max(0, months.indexOf(selectedMonth));
  const month = months[monthIndex];
  const days = dateArrayMemo.filter((day) => day.dateStringFrom.format("YYYY-MM") === month);

  return (
    <Section
      title='Daily revenue'
      description='Each day runs from 11 AM to 11 AM.'
      action={
        month && (
          <div className='flex items-center gap-1'>
            <Button
              size='icon-xl'
              variant='outline'
              className='cursor-pointer'
              aria-label='Previous month'
              disabled={monthIndex >= months.length - 1}
              onClick={() => setSelectedMonth(months[monthIndex + 1])}
            >
              <ChevronLeft />
            </Button>
            <span className='w-40 text-center text-lg font-bold'>{dayjs(`${month}-01`).format("MMMM YYYY")}</span>
            <Button
              size='icon-xl'
              variant='outline'
              className='cursor-pointer'
              aria-label='Next month'
              disabled={monthIndex === 0}
              onClick={() => setSelectedMonth(months[monthIndex - 1])}
            >
              <ChevronRight />
            </Button>
          </div>
        )
      }
    >
      {days.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              {/* Portrait has no room for these four; View details lists them. */}
              <TableHead className='hidden text-right lg:table-cell'>Tables</TableHead>
              <TableHead className='hidden text-right lg:table-cell'>Orders</TableHead>
              <TableHead className='hidden text-right lg:table-cell'>Plasada</TableHead>
              <TableHead className='hidden text-right lg:table-cell'>Locker</TableHead>
              <TableHead className='text-right'>Total sales</TableHead>
              <TableHead className='text-right'>Not yet paid</TableHead>
              <TableHead className='text-right'>Expenses</TableHead>
              <TableHead className='text-right'>Income</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {days.map(({ dateStringFrom, items }) => {
              const totals = {
                tables: getTotalAmount(items.tableHistory),
                orders: getTotalAmount(items.orders),
                plasada: getTotalAmount(items.plasada),
                locker: getTotalAmount(items.lockerPayments),
                pending: getTotalAmount(items.pendingPayment),
                expenses: getTotalAmount(items.expenses),
              };
              return (
                <TableRow key={dateStringFrom.valueOf()} className='tabular-nums'>
                  <TableCell className='font-semibold'>{dateStringFrom.format("ddd, MMM D")}</TableCell>
                  <TableCell className='hidden text-right lg:table-cell'>{peso(totals.tables)}</TableCell>
                  <TableCell className='hidden text-right lg:table-cell'>{peso(totals.orders)}</TableCell>
                  <TableCell className='hidden text-right lg:table-cell'>{peso(totals.plasada)}</TableCell>
                  <TableCell className='hidden text-right lg:table-cell'>{peso(totals.locker)}</TableCell>
                  <TableCell className='text-right'>{peso(getGross(totals))}</TableCell>
                  <TableCell className='text-right'>{peso(totals.pending)}</TableCell>
                  <TableCell className='text-right'>{peso(totals.expenses)}</TableCell>
                  <TableCell className='text-right font-bold'>{peso(getIncome(totals))}</TableCell>
                  <TableCell className='text-right'>
                    <Button
                      variant='outline'
                      className='cursor-pointer'
                      aria-label={`View details of ${dateStringFrom.format("MMMM D")}`}
                      onClick={() => setViewDay(dateStringFrom)}
                    >
                      View details
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <EmptyState>No records yet.</EmptyState>
      )}

      {viewDay && (
        <Modal size='xl' title={viewDay.format("dddd, MMMM D, YYYY")} onClose={() => setViewDay(null)}>
          <DailyReport data={viewRecords} dayStart={viewDay} />
        </Modal>
      )}
    </Section>
  );
}
