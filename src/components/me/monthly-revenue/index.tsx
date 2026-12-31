import React from "react";
import dayjs from "dayjs";
import { TotalLine } from "../shared/daily-totals";
import { peso, Section } from "../shared/section";
import storage, { onStorageChange } from "@/lib/localforage";
import { createDateFilter, parseAmount, roundToCentavos } from "@/lib/utils";
import {
  TBaleList,
  TLockerList,
  TOtherOrdersOpts,
  TOutList,
  TPaidPendingPaymentList,
  TTableOpts,
  TUtangList,
} from "../tables/types";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PAID_PENDING_PAYMENT_STORAGE_KEY } from "@/lib/pending-payment-audit";
import { flattenLockerPayments, LOCKER_STORAGE_KEY, type TLockerPaymentRecord } from "@/lib/locker-utils";

type MonthBreakdown = {
  label: string;
  from: dayjs.Dayjs;
  to: dayjs.Dayjs;
  filteredOrders: TOtherOrdersOpts;
  filteredExpenses: TOutList;
  filteredTableHistory: TTableOpts;
  filteredPendingPayments: TOtherOrdersOpts;
  filteredPlasada: TOutList;
  filteredLockerPayments: TLockerPaymentRecord[];
  filteredBale: TBaleList;
  filteredUtang: TUtangList;
  filteredUtangPayments: TUtangList;
  filteredPaidPendingPayments: TPaidPendingPaymentList;
  paidPendingPaymentIds: string[];
};

type RegularIncomeEvent = {
  date: string;
  timestamp: number;
  type: "Table rates" | "Orders" | "Plasada" | "Utang payment" | "Locker" | `Pending payment - ${string}`;
  description: string;
  amount: number;
};

const getAmount = (amount: string | number | undefined) => parseAmount(amount);
const getPreciseTimestamp = (date: string, id?: string) => {
  const parsedDate = dayjs(date);
  if (!parsedDate.isValid()) return Number.NaN;

  // Minute-precision dates (e.g. "YYYY/MM/DD hh:mm A") lack seconds; use the millisecond `id` when in the same minute.
  const hasExplicitSeconds = /\d{2}:\d{2}:\d{2}/.test(date);
  if (!hasExplicitSeconds && id) {
    const parsedId = dayjs(id);
    if (
      parsedId.isValid() &&
      parsedId.format("YYYY/MM/DD hh:mm A") === parsedDate.format("YYYY/MM/DD hh:mm A")
    ) {
      return parsedId.valueOf();
    }
  }

  return parsedDate.valueOf();
};
const sumAmounts = (items: Array<{ amount?: string | number }>) =>
  roundToCentavos(items.reduce((total, item) => total + getAmount(item.amount), 0));
const getMonthTotals = (month: MonthBreakdown) => {
  const paidPendingPaymentIds = new Set(month.paidPendingPaymentIds);
  const paidPendingPlasada = month.filteredPaidPendingPayments.filter((payment) => payment.is_plasada);
  const paidPendingTable = month.filteredPaidPendingPayments.filter((payment) => payment.is_table);
  const paidPendingOrders = month.filteredPaidPendingPayments.filter(
    (payment) => !payment.is_plasada && !payment.is_table,
  );
  const totalTableRates = sumAmounts(month.filteredTableHistory) + sumAmounts(paidPendingTable);
  const totalPlasada =
    sumAmounts(month.filteredPlasada.filter((record) => !paidPendingPaymentIds.has(record.id || ""))) +
    sumAmounts(paidPendingPlasada);
  const totalBale = sumAmounts(month.filteredBale);
  const unpaidUtang = month.filteredUtang.filter((entry) => !entry.paidAt);
  const totalUtangUnpaid = sumAmounts(unpaidUtang);
  const totalUtangIssued = sumAmounts(month.filteredUtang);
  const totalUtangPayments = sumAmounts(
    month.filteredUtangPayments.map((entry) => ({ amount: entry.paidAmount ?? entry.amount })),
  );
  const totalOrders =
    sumAmounts(month.filteredOrders.filter((order) => !paidPendingPaymentIds.has(order.id))) +
    sumAmounts(paidPendingOrders);
  const totalPendingPayments = sumAmounts(month.filteredPendingPayments);
  const totalExpenses = sumAmounts(month.filteredExpenses);
  const totalLockerIncome = sumAmounts(month.filteredLockerPayments);
  const totalAmount = totalPlasada + totalOrders + totalTableRates + totalLockerIncome;

  return {
    totalTableRates,
    totalOrders,
    totalPlasada,
    totalLockerIncome,
    totalAmount,
    totalPendingPayments,
    totalBale,
    totalUtangIssued,
    totalUtangPayments,
    totalUtangUnpaid,
    totalExpenses,
    totalIncome: totalAmount - totalExpenses - totalBale - totalUtangIssued + totalUtangPayments,
  };
};
const readStorageList = async <T,>(key: string): Promise<T[]> => {
  const value = await storage.getItem<unknown>(key);
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) {
    console.error(`Expected local storage key "${key}" to contain a list.`);
    return [];
  }
  return value.filter((item) => item !== null && typeof item === "object") as T[];
};

/** The month at a glance. Pending payments stand apart: they are not income until they are paid, nor an expense. */
const AuditSummary = ({ month }: { month: MonthBreakdown }) => {
  const { totalIncome, totalPendingPayments } = getMonthTotals(month);
  const totalOut = sumAmounts([...month.filteredExpenses, ...month.filteredBale, ...month.filteredUtang]);
  const pending = [...month.filteredPendingPayments].reverse();

  return (
    <div className='space-y-3'>
      <div className='grid grid-cols-3 gap-3 rounded-lg border p-3'>
        <div>
          <div className='text-sm'>Income received</div>
          <div className='text-lg font-bold text-primary'>+{peso(totalIncome + totalOut)}</div>
        </div>
        <div>
          <div className='text-sm'>Expenses, bale and utang</div>
          <div className='text-lg font-bold text-red-700'>-{peso(totalOut)}</div>
        </div>
        <div>
          <div className='text-sm'>Balance</div>
          <div className='text-lg font-bold'>{peso(totalIncome)}</div>
        </div>
      </div>
      {pending.length > 0 && (
        <details className='rounded-lg border border-amber-300 bg-amber-50 p-3'>
          <summary className='cursor-pointer font-semibold'>
            Pending, not yet received: {peso(totalPendingPayments)} ({pending.length})
          </summary>
          <p className='pt-1 text-sm text-muted-foreground'>
            Not in the balance. Each one is added as income on the day it is paid.
          </p>
          <ul className='max-h-60 divide-y divide-amber-200 overflow-auto pt-2'>
            {pending.map((payment) => (
              <li key={payment.id} className='flex gap-3 py-2'>
                <span className='w-40 shrink-0'>{dayjs(payment.date).format("MMM D, YYYY h:mm A")}</span>
                <span className='flex-1'>
                  {payment.is_plasada
                    ? `Plasada ${payment.remarks || ""}`
                    : [payment.name, payment.is_table ? "" : payment.item].filter(Boolean).join(" - ") || "Pending"}
                </span>
                <span className='font-semibold'>{peso(getAmount(payment.amount))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

export default function MonthlyRevenue() {
  const [myMonths, setMyMonths] = React.useState<MonthBreakdown[]>([]);
  const [selectedMonth, setSelectedMonth] = React.useState<MonthBreakdown | null>(null);
  const [selectedAuditKey, setSelectedAuditKey] = React.useState<string | null>(null);

  React.useEffect(() => {
    const load = async () => {
      const startDate = dayjs("2026-07-01");
      const now = dayjs();

      const [
        orders,
        expenses,
        tableHistory,
        pendingPayment,
        plasada,
        bale,
        utang,
        paidPendingPayments,
        lockers,
      ] = await Promise.all([
        readStorageList<TOtherOrdersOpts[number]>("other_orders"),
        readStorageList<TOutList[number]>("out_list"),
        readStorageList<TTableOpts[number]>("all_tables_list"),
        readStorageList<TOtherOrdersOpts[number]>("pending_payment"),
        readStorageList<TOutList[number]>("plasada_list"),
        readStorageList<TBaleList[number]>("bale_list"),
        readStorageList<TUtangList[number]>("utang_list"),
        readStorageList<TPaidPendingPaymentList[number]>(PAID_PENDING_PAYMENT_STORAGE_KEY),
        readStorageList<TLockerList[number]>(LOCKER_STORAGE_KEY),
      ]);
      const lockerPayments = flattenLockerPayments(lockers);
      const unpaidPendingPayments = pendingPayment.filter(
        (payment) => !payment?.mop || payment.mop.trim().length === 0,
      );
      const tablePendingDeductionById = new Map<string, number>();
      for (const payment of unpaidPendingPayments) {
        if (!payment?.is_table || !payment.id) continue;
        tablePendingDeductionById.set(
          payment.id,
          (tablePendingDeductionById.get(payment.id) || 0) + getAmount(payment.amount),
        );
      }
      for (const payment of paidPendingPayments) {
        if (!payment?.is_table || !payment.id) continue;
        tablePendingDeductionById.set(
          payment.id,
          (tablePendingDeductionById.get(payment.id) || 0) + getAmount(payment.amount),
        );
      }
      const adjustedTableHistory = tableHistory.map((record) => {
        const deduction = tablePendingDeductionById.get(record.id) || 0;
        if (deduction <= 0) return record;
        return {
          ...record,
          amount: String(roundToCentavos(Math.max(0, getAmount(record.amount) - deduction))),
        };
      });
      const getOrders = createDateFilter(
        orders?.filter((x) => x?.mop && x?.mop?.length > 0),
        "date",
      );
      const getBale = createDateFilter(
        bale,
        "date",
      );
      const getUtang = createDateFilter(
        utang,
        "date",
      );
      const getUtangPayments = createDateFilter(
        utang.filter((record) => Boolean(record.paidAt)),
        "paidAt",
      );
      const getExpenses = createDateFilter(
        expenses.filter((expense) => getAmount(expense?.amount) > 0),
        "date",
      );
      const getTableHistory = createDateFilter(
        adjustedTableHistory.filter((record) => record?.status === "Timed out"),
        "in",
      );
      const getPendingPayments = createDateFilter(
        unpaidPendingPayments,
        "date",
      );
      const getPlasada = createDateFilter(
        plasada.filter(
            (record) => typeof record?.mop !== "string" || record.mop.trim().length > 0,
          ),
        "date",
      );
      const getPaidPendingPayments = createDateFilter(
        paidPendingPayments,
        "paidAt",
      );
      const getLockerPayments = createDateFilter(
        lockerPayments,
        "date",
      );
      const months: MonthBreakdown[] = [];

      let month = startDate.startOf("month");

      while (month.isBefore(now, "month") || month.isSame(now, "month")) {
        const from = month.startOf("month");
        const to = month.isSame(now, "month") ? now : month.endOf("month");

        // A month ends at its last second (or "now"), so that second still belongs to it.
        const filteredOrders = getOrders(from, to, true);
        const filteredBale = getBale(from, to, true);
        const filteredUtang = getUtang(from, to, true);
        const filteredUtangPayments = getUtangPayments(from, to, true);
        const filteredExpenses = getExpenses(from, to, true);
        const filteredTableHistory = getTableHistory(from, to, true);
        const filteredPendingPayments = getPendingPayments(from, to, true);
        const filteredPlasada = getPlasada(from, to, true);
        const filteredPaidPendingPayments = getPaidPendingPayments(from, to, true);
        const filteredLockerPayments = getLockerPayments(from, to, true);

        months.push({
          label: month.format("MMMM YYYY"),
          from,
          to,
          filteredOrders,
          filteredExpenses,
          filteredTableHistory,
          filteredPendingPayments,
          filteredPlasada,
          filteredLockerPayments,
          filteredBale,
          filteredUtang,
          filteredUtangPayments,
          filteredPaidPendingPayments,
          paidPendingPaymentIds: paidPendingPayments.map((payment) => payment.id),
        });
        month = month.add(1, "month");
      }

      setMyMonths(months);
      setSelectedMonth((selected) =>
        selected ? months.find((item) => item.label === selected.label) || selected : null,
      );
    };
    load();

    return onStorageChange(
      [
        "other_orders",
        "out_list",
        "all_tables_list",
        "pending_payment",
        "plasada_list",
        "bale_list",
        "utang_list",
        PAID_PENDING_PAYMENT_STORAGE_KEY,
        LOCKER_STORAGE_KEY,
      ],
      () => {
        load();
      },
    );
  }, []);

  const regularIncomeEvents = React.useMemo<RegularIncomeEvent[]>(() => {
    if (!selectedMonth) return [];

    return [
      ...selectedMonth.filteredTableHistory
        .filter((record) => getAmount(record.amount) > 0)
        .map((record) => ({
          date: record.in,
          timestamp: getPreciseTimestamp(record.in, record.id),
          type: "Table rates" as const,
          description: record.value?.replaceAll("_", " ") || "Table",
          amount: getAmount(record.amount),
        })),
      ...selectedMonth.filteredOrders
        .filter((record) => !selectedMonth.paidPendingPaymentIds.includes(record.id))
        .map((record) => ({
          date: record.date,
          timestamp: getPreciseTimestamp(record.date, record.id),
          type: "Orders" as const,
          description: [record.name, record.item].filter(Boolean).join(" - ") || "Order",
          amount: getAmount(record.amount),
        })),
      ...selectedMonth.filteredPaidPendingPayments.map((payment) => ({
        date: payment.paidAt,
        timestamp: getPreciseTimestamp(payment.paidAt, payment.id),
        type: `Pending payment - ${payment.name || "Unknown"}` as const,
        description: payment.is_plasada
          ? [payment.remarks, payment.parada ? `Parada: ${payment.parada}` : ""].filter(Boolean).join(" - ") ||
            "Paid pending plasada"
          : payment.item || payment.remarks || payment.name || "Paid pending payment",
        amount: getAmount(payment.amount),
      })),
      ...selectedMonth.filteredPlasada
        .filter((record) => !selectedMonth.paidPendingPaymentIds.includes(record.id || ""))
        .map((record) => ({
          date: record.date,
          timestamp: getPreciseTimestamp(record.date, record.id),
          type: "Plasada" as const,
          description: record.label || "Plasada",
          amount: getAmount(record.amount),
        })),
      ...selectedMonth.filteredUtangPayments.map((utang) => {
        const date = utang.paidAt || utang.date;
        return {
          date,
          timestamp: getPreciseTimestamp(date, utang.id),
          type: "Utang payment" as const,
          description: [utang.name, utang.remarks].filter(Boolean).join(" - ") || "Utang payment",
          amount: getAmount(utang.paidAmount ?? utang.amount),
        };
      }),
      ...selectedMonth.filteredLockerPayments.map((locker) => ({
        date: locker.date,
        timestamp: getPreciseTimestamp(locker.date, locker.id),
        type: "Locker" as const,
        description: [
          locker.lockerNo ? `Locker #${locker.lockerNo.replace(/^#/, "")}` : "",
          locker.userName,
          `${locker.months} ${locker.months === 1 ? "mo" : "mos"}`,
          locker.remarks,
        ]
          .filter(Boolean)
          .join(" - "),
        amount: getAmount(locker.amount),
      })),
    ]
      .filter((event) => Number.isFinite(event.timestamp))
      .sort((first, second) => first.timestamp - second.timestamp);
  }, [selectedMonth]);

  const monthlyAuditItems = React.useMemo(() => {
    if (!selectedMonth) return [];

    const chronologicalItems = [
      ...selectedMonth.filteredExpenses.map((expense, index) => ({
        type: "Expense" as const,
        date: expense.date,
        timestamp: getPreciseTimestamp(expense.date, expense.id),
        description: expense.label || expense.remarks || "Expense",
        amount: getAmount(expense.amount),
        key: `expense-${expense.date}-${index}`,
      })),
      ...selectedMonth.filteredBale.map((bale) => ({
        type: "Bale" as const,
        date: bale.date,
        timestamp: getPreciseTimestamp(bale.date, bale.id),
        description: [bale.name, bale.remarks].filter(Boolean).join(" - ") || "Bale",
        amount: getAmount(bale.amount),
        key: `bale-${bale.id}`,
      })),
      ...selectedMonth.filteredUtang.map((utang) => ({
        type: "Utang" as const,
        date: utang.date,
        timestamp: getPreciseTimestamp(utang.date, utang.id),
        description: [utang.name, utang.remarks].filter(Boolean).join(" - ") || "Utang",
        amount: getAmount(utang.amount),
        key: `utang-${utang.id}`,
      })),
    ]
      .filter((item) => Number.isFinite(item.timestamp))
      .sort((first, second) => first.timestamp - second.timestamp);

    let incomeCursor = 0;
    let runningBalance = 0;
    let previousDate: string | null = null;

    return chronologicalItems
      .map((item) => {
        const auditEvents: RegularIncomeEvent[] = [];

        if (Number.isFinite(item.timestamp)) {
          while (
            incomeCursor < regularIncomeEvents.length &&
            regularIncomeEvents[incomeCursor].timestamp <= item.timestamp
          ) {
            auditEvents.push(regularIncomeEvents[incomeCursor]);
            incomeCursor += 1;
          }
        }

        const totalIncomeBefore = auditEvents.reduce((total, event) => total + event.amount, 0);
        const previousBalance = runningBalance;
        const prevDate = previousDate;
        runningBalance += totalIncomeBefore - item.amount;
        previousDate = item.date;

        return {
          ...item,
          auditEvents,
          totalIncomeBefore,
          previousBalance,
          previousDate: prevDate,
          currentAmount: runningBalance,
        };
      })
      .reverse();
  }, [regularIncomeEvents, selectedMonth]);

  const selectedAuditItem = React.useMemo(
    () => monthlyAuditItems.find((item) => item.key === selectedAuditKey) ?? null,
    [monthlyAuditItems, selectedAuditKey],
  );

  const expenseAuditRows = React.useMemo(() => {
    if (!selectedAuditItem) return [];
    let currentAmount = selectedAuditItem.previousBalance;

    return selectedAuditItem.auditEvents
      .map((event) => {
        currentAmount += event.amount;
        return { ...event, currentAmount };
      })
      .reverse();
  }, [selectedAuditItem]);

  return (
    <Section title='Monthly breakdown'>
      <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
        {[...myMonths].reverse().map((month) => {
          const totals = getMonthTotals(month);
          return (
            <section key={month.label} aria-label={month.label} className='flex flex-col rounded-lg border p-4'>
              <h3 className='pb-1 text-lg font-bold'>{month.label}</h3>
              <TotalLine label='Tables' amount={totals.totalTableRates} />
              <TotalLine label='Orders' amount={totals.totalOrders} />
              <TotalLine label='Plasada' amount={totals.totalPlasada} />
              <TotalLine label='Locker' amount={totals.totalLockerIncome} />
              <TotalLine kind='total' label='Total received' amount={totals.totalAmount} />
              <TotalLine kind='subtract' label='Expenses' amount={totals.totalExpenses} />
              <TotalLine kind='subtract' label='Bale' amount={totals.totalBale} />
              <TotalLine kind='subtract' label='Utang given' amount={totals.totalUtangIssued} />
              <TotalLine label='Utang paid back' amount={totals.totalUtangPayments} />
              <TotalLine kind='total' label='Income' amount={totals.totalIncome} />
              <div className='mt-2 border-t border-dashed pt-1 text-sm text-muted-foreground'>
                <TotalLine label='Pending payments (not in income)' amount={totals.totalPendingPayments} />
                <TotalLine label="This month's utang still unpaid" amount={totals.totalUtangUnpaid} />
              </div>
              <Button
                size='xl'
                variant='outline'
                className='mt-3 cursor-pointer'
                aria-label={`View details of ${month.label}`}
                onClick={() => {
                  setSelectedAuditKey(null);
                  setSelectedMonth(month);
                }}
              >
                View details
              </Button>
            </section>
          );
        })}
      </div>
      <Dialog
        open={selectedMonth !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedMonth(null);
            setSelectedAuditKey(null);
          }
        }}
      >
        <DialogContent className='max-h-[90vh] w-[calc(100%-2rem)] max-w-6xl overflow-y-auto sm:max-w-6xl'>
          <DialogHeader>
            <DialogTitle>
              {selectedAuditItem
                ? `${selectedAuditItem.description} Audit`
                : `${selectedMonth?.label} Expense Audits`}
            </DialogTitle>
            <DialogDescription>
              {selectedAuditItem ? (
                <>
                  {selectedAuditItem.previousDate ? (
                    <>
                      Changes since{" "}
                      <span className='text-sky-700'>
                        {dayjs(selectedAuditItem.previousDate).format("MMM D, YYYY h:mm A")}
                      </span>
                    </>
                  ) : (
                    "Changes since the start of the month"
                  )}{" "}
                  through{" "}
                  <span className='text-sky-700'>
                    {dayjs(selectedAuditItem.date).format("MMM D, YYYY h:mm A")}
                  </span>
                  .
                </>
              ) : (
                "Money that went out: expenses, bale and utang. View details shows the income received before each one."
              )}
            </DialogDescription>
          </DialogHeader>

          {selectedMonth && (
            <>
              {selectedAuditItem ? (
                <>
                  <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3'>
                    <div>
                      <div className='font-semibold'>{selectedAuditItem.description}</div>
                      <div className='text-sm text-muted-foreground'>
                        {dayjs(selectedAuditItem.date).format("MMM D, YYYY h:mm A")} ·{" "}
                        {selectedAuditItem.type}{" "}
                        <span
                          className={`font-semibold ${
                            selectedAuditItem.type === "Bale" || selectedAuditItem.type === "Utang"
                                ? "text-sky-700"
                                : "text-red-700"
                          }`}
                        >
                          -
                          {peso(selectedAuditItem.amount)}
                        </span>
                      </div>
                    </div>
                    <div className='text-right'>
                      <div className='text-sm'>Total Income before this entry</div>
                      <div className='font-bold text-primary'>
                        +{peso(selectedAuditItem.totalIncomeBefore)}
                      </div>
                      <div className='mt-2 text-sm'>
                        {selectedAuditItem.type === "Expense"
                          ? "Balance after this expense"
                          : "Balance after this entry"}
                      </div>
                      <div className='font-bold text-foreground'>
                        {peso(selectedAuditItem.currentAmount)}
                      </div>
                      <div className='mt-2 text-sm'>Current month-to-date income</div>
                      <div className='font-bold text-foreground'>
                        {peso(getMonthTotals(selectedMonth).totalIncome)}
                      </div>
                    </div>
                  </div>
                  <Button size='xl' onClick={() => setSelectedAuditKey(null)}>
                    Back to expense audits
                  </Button>
                  <div className='max-h-[55vh] overflow-auto'>
                    <Table>
                      <TableHeader className='sticky top-0 bg-muted'>
                        <TableRow>
                          <TableHead>Date &amp; time</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className='text-right'>Amount</TableHead>
                          <TableHead className='text-right'>Balance after</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {expenseAuditRows.length > 0 ? (
                          expenseAuditRows.map((event, index) => (
                            <TableRow key={`${event.type}-${event.date}-${index}`}>
                              <TableCell>{dayjs(event.date).format("MMM D, YYYY h:mm A")}</TableCell>
                              <TableCell>{event.type}</TableCell>
                              <TableCell className='max-w-72 whitespace-normal'>
                                <div className='line-clamp-3' title={event.description}>
                                  {event.description}
                                </div>
                              </TableCell>
                              <TableCell className='text-right font-medium text-primary'>
                                +{peso(event.amount)}
                              </TableCell>
                              <TableCell className='text-right font-semibold text-foreground'>
                                {peso(event.currentAmount)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={5} className='py-8 text-center text-muted-foreground'>
                              No income received before this entry.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              ) : (
                <>
                  <AuditSummary month={selectedMonth} />
                  <div className='max-h-[55vh] overflow-auto'>
                    <Table>
                      <TableHeader className='sticky top-0 bg-muted'>
                        <TableRow>
                          <TableHead>Date &amp; time</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className='text-right'>Income before</TableHead>
                          <TableHead className='text-right'>Amount</TableHead>
                          <TableHead className='text-right'>Balance after</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {monthlyAuditItems.length > 0 ? (
                          monthlyAuditItems.map((item) => {
                            const auditEventCount = item.auditEvents.length;

                            return (
                              <TableRow key={item.key}>
                                <TableCell>{dayjs(item.date).format("MMM D, h:mm A")}</TableCell>
                                <TableCell
                                  className={
                                    item.type === "Bale" || item.type === "Utang"
                                      ? "text-sky-700"
                                      : ""
                                  }
                                >
                                  {item.type}
                                </TableCell>
                                <TableCell className='max-w-72 whitespace-normal'>
                                  {item.description}
                                </TableCell>
                                <TableCell className='text-right font-medium text-primary'>
                                  +{peso(item.totalIncomeBefore)}
                                </TableCell>
                                <TableCell
                                  className={`text-right font-medium ${
                                    item.type === "Bale" || item.type === "Utang"
                                      ? "text-sky-700"
                                      : "text-red-700"
                                  }`}
                                >
                                  -
                                  {peso(item.amount)}
                                </TableCell>
                                <TableCell className='text-right font-semibold text-foreground'>
                                  {peso(item.currentAmount)}
                                </TableCell>
                                <TableCell className='text-right'>
                                  {auditEventCount > 0 && (
                                    <Button variant='outline' className='cursor-pointer' onClick={() => setSelectedAuditKey(item.key)}>
                                      View details ({auditEventCount})
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })
                        ) : (
                          <TableRow>
                            <TableCell colSpan={7} className='py-8 text-center text-muted-foreground'>
                              No expense, bale or utang entries for this month.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </Section>
  );
}
