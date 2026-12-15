import React from "react";
import dayjs from "dayjs";
import { Card } from "@/components/ui/card";
import storage, { onStorageChange } from "@/lib/localforage";
import { convertCurrency, filterObject } from "@/lib/utils";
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

type LedgerEvent = {
  date: string;
  type:
    | "Table rates"
    | "Orders"
    | "Plasada"
    | "Locker"
    | "Bale"
    | "Utang"
    | "Utang Income"
    | "Expenses"
    | "Pending payments"
    | `Pending payment - ${string}`;
  description: string;
  amount: number;
  kind: "income" | "expense" | "bale" | "utang";
};

const getAmount = (amount: string | number | undefined) => Number.parseInt(String(amount || "0"), 10) || 0;
const sumAmounts = (items: Array<{ amount?: string | number }>) =>
  items.reduce((total, item) => total + getAmount(item.amount), 0);
const getMonthTotals = (month: MonthBreakdown) => {
  const totalTableRates = sumAmounts(month.filteredTableHistory);
  const totalPlasada = sumAmounts(month.filteredPlasada);
  const totalBale = sumAmounts(month.filteredBale);
  const paidUtang = month.filteredUtang.filter((entry) => Boolean(entry.paidAt));
  const unpaidUtang = month.filteredUtang.filter((entry) => !entry.paidAt);
  const totalUtangPaid = sumAmounts(paidUtang.map((entry) => ({ amount: entry.paidAmount ?? entry.amount })));
  const totalUtangUnpaid = sumAmounts(unpaidUtang);
  const totalUtangIssued = sumAmounts(month.filteredUtang);
  const totalUtangPayments = sumAmounts(
    month.filteredUtangPayments.map((entry) => ({ amount: entry.paidAmount ?? entry.amount })),
  );
  const paidPendingPaymentIds = new Set(month.paidPendingPaymentIds);
  const totalOrders =
    sumAmounts(month.filteredOrders.filter((order) => !paidPendingPaymentIds.has(order.id))) +
    sumAmounts(month.filteredPaidPendingPayments);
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
    totalUtangPaid,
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

export default function MonthlyRevenue() {
  const [myMonths, setMyMonths] = React.useState<MonthBreakdown[]>([]);
  const [selectedMonth, setSelectedMonth] = React.useState<MonthBreakdown | null>(null);
  const [selectedExpense, setSelectedExpense] = React.useState<TOutList[number] | null>(null);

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
      const months: MonthBreakdown[] = [];

      let month = startDate.startOf("month");

      while (month.isBefore(now, "month") || month.isSame(now, "month")) {
        const from = month.startOf("month");
        const to = month.isSame(now, "month") ? now : month.endOf("month");

        const filteredOrders = filterObject({
          object: orders?.filter((x) => x?.mop && x?.mop?.length > 0),
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });
        const filteredBale = filterObject({
          object: bale,
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });
        const filteredUtang = filterObject({
          object: utang,
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });
        const filteredUtangPayments = filterObject({
          object: utang.filter((record) => Boolean(record.paidAt)),
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "paidAt",
        });
        const filteredExpenses = filterObject({
          object: expenses.filter((expense) => Number.parseInt(expense?.amount || "0", 10) > 0),
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });
        const filteredTableHistory = filterObject({
          object: tableHistory.filter((record) => record?.status === "Timed out"),
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "in",
        });
        const filteredPendingPayments = filterObject({
          object: pendingPayment,
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });
        const filteredPlasada = filterObject({
          object: plasada,
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });
        const filteredPaidPendingPayments = filterObject({
          object: paidPendingPayments,
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "paidAt",
        });
        const filteredLockerPayments = filterObject({
          object: lockerPayments,
          filter_from: from.toDate(),
          filter_to: to.toDate(),
          propertyName: "date",
        });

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

  const ledgerEvents = React.useMemo<LedgerEvent[]>(() => {
    if (!selectedMonth) return [];

    return [
      ...selectedMonth.filteredTableHistory.map((record) => ({
        date: record.in,
        type: "Table rates" as const,
        description: record.value?.replaceAll("_", " ") || "Table",
        amount: getAmount(record.amount),
        kind: "income" as const,
      })),
      ...selectedMonth.filteredBale.map((record) => ({
        date: record.date,
        type: "Bale" as const,
        description: [record.name, record.remarks].filter(Boolean).join(" - ") || "Bale",
        amount: getAmount(record.amount),
        kind: "bale" as const,
      })),
      ...selectedMonth.filteredUtang.map((record) => ({
        date: record.date,
        type: "Utang" as const,
        description: [record.name, record.remarks].filter(Boolean).join(" - ") || "Utang",
        amount: getAmount(record.amount),
        kind: "utang" as const,
      })),
      ...selectedMonth.filteredUtangPayments.map((record) => ({
        date: record.paidAt || record.date,
        type: "Utang Income" as const,
        description: [record.name, record.remarks].filter(Boolean).join(" - ") || "Utang payment",
        amount: getAmount(record.paidAmount ?? record.amount),
        kind: "income" as const,
      })),
      ...selectedMonth.filteredOrders
        .filter((record) => !selectedMonth.paidPendingPaymentIds.includes(record.id))
        .map((record) => ({
          date: record.date,
          type: "Orders" as const,
          description: [record.name, record.item].filter(Boolean).join(" - ") || "Order",
          amount: getAmount(record.amount),
          kind: "income" as const,
        })),
      ...selectedMonth.filteredPaidPendingPayments.map((payment) => ({
        date: payment.paidAt,
        type: `Pending payment - ${payment.name || "Unknown"}` as const,
        description: payment.item || payment.remarks || payment.name || "Paid pending payment",
        amount: getAmount(payment.amount),
        kind: "income" as const,
      })),
      ...selectedMonth.filteredPlasada.map((record) => ({
        date: record.date,
        type: "Plasada" as const,
        description: record.label || "Plasada",
        amount: getAmount(record.amount),
        kind: "income" as const,
      })),
      ...selectedMonth.filteredLockerPayments.map((record) => ({
        date: record.date,
        type: "Locker" as const,
        description:
          [
            record.lockerNo ? `Locker #${record.lockerNo}` : "",
            record.userName,
            `${record.months} ${record.months === 1 ? "mo" : "mos"}`,
            record.remarks,
          ]
            .filter(Boolean)
            .join(" - ") || "Locker",
        amount: getAmount(record.amount),
        kind: "income" as const,
      })),
      ...selectedMonth.filteredExpenses.map((record) => ({
        date: record.date,
        type: "Expenses" as const,
        description: record.label || record.remarks || "Expense",
        amount: getAmount(record.amount),
        kind: "expense" as const,
      })),
    ].sort((first, second) => dayjs(second.date).valueOf() - dayjs(first.date).valueOf());
  }, [selectedMonth]);

  const getCurrentAmountThrough = React.useCallback(
    (date: string) => {
      const cutoff = dayjs(date);
      return ledgerEvents.reduce((total, event) => {
        const eventDate = dayjs(event.date);
        if (!eventDate.isValid() || eventDate.isAfter(cutoff)) return total;
        if (event.kind === "income") return total + event.amount;
        if (event.kind === "expense" || event.kind === "bale" || event.kind === "utang") {
          return total - event.amount;
        }
        return total;
      }, 0);
    },
    [ledgerEvents],
  );

  const previousExpense = selectedExpense
    ? selectedMonth?.filteredExpenses
        .filter((expense) => dayjs(expense.date).isBefore(dayjs(selectedExpense.date)))
        .sort((first, second) => dayjs(second.date).valueOf() - dayjs(first.date).valueOf())[0]
    : undefined;

  const getExpenseAuditEvents = React.useCallback(
    (expense: TOutList[number]) => {
      const expenseDate = dayjs(expense.date);
      const previousExpense = selectedMonth?.filteredExpenses
        .filter((item) => dayjs(item.date).isBefore(expenseDate))
        .sort((first, second) => dayjs(second.date).valueOf() - dayjs(first.date).valueOf())[0];
      const previousExpenseDate = previousExpense ? dayjs(previousExpense.date) : null;

      return ledgerEvents.filter(
        (event) =>
          event.kind !== "expense" &&
          dayjs(event.date).isValid() &&
          (!previousExpenseDate || dayjs(event.date).isAfter(previousExpenseDate)) &&
          !dayjs(event.date).isAfter(expenseDate),
      );
    },
    [ledgerEvents, selectedMonth],
  );

  const expenseAuditEvents = React.useMemo(() => {
    if (!selectedExpense) return [];
    return getExpenseAuditEvents(selectedExpense);
  }, [getExpenseAuditEvents, selectedExpense]);

  const expenseAuditRows = React.useMemo(() => {
    if (!selectedExpense) return [];
    let currentAmount = previousExpense ? getCurrentAmountThrough(previousExpense.date) : 0;

    return [...expenseAuditEvents]
      .sort((first, second) => dayjs(first.date).valueOf() - dayjs(second.date).valueOf())
      .map((event) => {
        if (event.kind === "income") currentAmount += event.amount;
        if (event.kind === "bale" || event.kind === "utang") currentAmount -= event.amount;
        return { ...event, currentAmount };
      })
      .reverse();
  }, [expenseAuditEvents, getCurrentAmountThrough, previousExpense, selectedExpense]);
  const currentAmountAfterExpense = selectedExpense ? getCurrentAmountThrough(selectedExpense.date) : 0;

  const getCurrentAmountAtExpense = (expense: TOutList[number]) => {
    return getCurrentAmountThrough(expense.date);
  };

  const getCurrentAmountAtBale = (bale: TBaleList[number]) => getCurrentAmountThrough(bale.date);
  const getCurrentAmountAtUtang = (utang: TUtangList[number]) => getCurrentAmountThrough(utang.date);

  const monthlyAuditItems = selectedMonth
    ? [
        ...selectedMonth.filteredExpenses.map((expense, index) => ({
          type: "Expense" as const,
          date: expense.date,
          description: expense.label || expense.remarks || "Expense",
          amount: getAmount(expense.amount),
          currentAmount: getCurrentAmountAtExpense(expense),
          key: `expense-${expense.date}-${index}`,
          expense,
          utang: null,
          isIncome: false,
        })),
        ...selectedMonth.filteredBale.map((bale) => ({
          type: "Bale" as const,
          date: bale.date,
          description: [bale.name, bale.remarks].filter(Boolean).join(" - ") || "Bale",
          amount: getAmount(bale.amount),
          currentAmount: getCurrentAmountAtBale(bale),
          key: `bale-${bale.id}`,
          expense: null,
          utang: null,
          isIncome: false,
        })),
        ...selectedMonth.filteredUtang.map((utang) => ({
          type: "Utang" as const,
          date: utang.date,
          description: [utang.name, utang.remarks].filter(Boolean).join(" - ") || "Utang",
          amount: getAmount(utang.amount),
          currentAmount: getCurrentAmountAtUtang(utang),
          key: `utang-${utang.id}`,
          expense: null,
          utang,
          isIncome: false,
        })),
        ...selectedMonth.filteredUtangPayments.map((utang) => ({
          type: "Utang Income" as const,
          date: utang.paidAt || utang.date,
          description: [utang.name, utang.remarks].filter(Boolean).join(" - ") || "Utang payment",
          amount: getAmount(utang.paidAmount ?? utang.amount),
          currentAmount: getCurrentAmountThrough(utang.paidAt || utang.date),
          key: `utang-income-${utang.id}`,
          expense: null,
          utang,
          isIncome: true,
        })),
        ...selectedMonth.filteredLockerPayments.map((locker) => ({
          type: "Locker Income" as const,
          date: locker.date,
          description:
            [
              locker.lockerNo ? `Locker #${locker.lockerNo}` : "",
              locker.userName,
              `${locker.months} ${locker.months === 1 ? "mo" : "mos"}`,
              locker.remarks,
            ]
              .filter(Boolean)
              .join(" - ") || "Locker payment",
          amount: getAmount(locker.amount),
          currentAmount: getCurrentAmountThrough(locker.date),
          key: `locker-income-${locker.id}`,
          expense: null,
          utang: null,
          isIncome: true,
        })),
      ].sort((first, second) => dayjs(second.date).valueOf() - dayjs(first.date).valueOf())
    : [];

  return (
    <Card className='space-y-5 p-5'>
      <h2 className='mb-2 text-lg font-bold'>Monthly Breakdown</h2>

      <div className=''>
        <Table>
          <TableHeader className='bg-gray-100/80'>
            <TableRow>
              <TableHead className='font-bold px-2 text-gray-600'>MONTH</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL TABLE RATES</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL ORDERS</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL PLASADA</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL LOCKER</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL AMOUNT</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL PENDING PAYMENTS</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL BALE</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>PAID UTANG</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>UNPAID UTANG</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL EXPENSES</TableHead>
              <TableHead className='font-bold px-2 text-gray-600'>TOTAL INCOME</TableHead>
              <TableHead className='font-bold px-2 '></TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {myMonths?.length > 0 ? (
              myMonths.map((item, key) => {
                const totals = getMonthTotals(item);

                return (
                  <TableRow key={key}>
                    <TableCell className='uppercase'>{item?.label}</TableCell>
                    <TableCell>{convertCurrency(totals.totalTableRates)}</TableCell>
                    <TableCell>{convertCurrency(totals.totalOrders)}</TableCell>
                    <TableCell>{convertCurrency(totals.totalPlasada)}</TableCell>
                    <TableCell>{convertCurrency(totals.totalLockerIncome)}</TableCell>

                    <TableCell>{convertCurrency(totals.totalAmount)}</TableCell>
                    <TableCell className='font-bold text-red-400'>
                      -{convertCurrency(totals.totalPendingPayments, false)}
                    </TableCell>
                    <TableCell className='font-bold text-blue-500'>
                      -{convertCurrency(totals.totalBale, false)}
                    </TableCell>
                    <TableCell className='font-bold text-green-500'>
                      +{convertCurrency(totals.totalUtangPaid, false)}
                    </TableCell>
                    <TableCell className='font-bold text-red-500'>
                      -{convertCurrency(totals.totalUtangUnpaid, false)}
                    </TableCell>
                    <TableCell className='text-red-400 font-bold'>
                      -{convertCurrency(totals.totalExpenses, false)}
                    </TableCell>
                    <TableCell className='text-green-400 font-bold'>
                      +{convertCurrency(totals.totalIncome, false)}
                    </TableCell>
                    <TableCell>
                      <Button
                        className='cursor-pointer'
                        onClick={() => {
                          setSelectedExpense(null);
                          setSelectedMonth(item);
                        }}
                      >
                        View details
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={13} className='text-center pt-5 text-gray-400'>
                  No data found...
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Dialog
        open={selectedMonth !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedMonth(null);
            setSelectedExpense(null);
          }
        }}
      >
        <DialogContent className='max-h-[90vh] w-[calc(100%-2rem)] max-w-6xl overflow-y-auto sm:max-w-6xl'>
          <DialogHeader>
            <DialogTitle>
              {selectedExpense
                ? `${selectedExpense.label || "Expense"} Audit`
                : `${selectedMonth?.label} Expense Audits`}
            </DialogTitle>
            <DialogDescription>
              {selectedExpense ? (
                <>
                  {previousExpense ? (
                    <>
                      Changes since{" "}
                      <span className='text-blue-500'>
                        {dayjs(previousExpense.date).format("MMM D, YYYY h:mm A")}
                      </span>
                    </>
                  ) : (
                    "Changes since the start of the month"
                  )}{" "}
                  through{" "}
                  <span className='text-blue-500'>
                    {dayjs(selectedExpense.date).format("MMM D, YYYY h:mm A")}
                  </span>
                  .
                </>
              ) : (
                "Select an expense to view income and pending-payment changes since the previous expense."
              )}
            </DialogDescription>
          </DialogHeader>

          {selectedMonth && (
            <>
              {selectedExpense ? (
                <>
                  <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3'>
                    <div>
                      <div className='font-semibold'>
                        {selectedExpense.label || selectedExpense.remarks || "Expense"}
                      </div>
                      <div className='text-sm text-muted-foreground'>
                        {dayjs(selectedExpense.date).format("MMM D, YYYY h:mm A")} · Expense{" "}
                        <span className='font-semibold text-red-500'>
                          -{convertCurrency(getAmount(selectedExpense.amount))}
                        </span>
                      </div>
                    </div>
                    <div className='text-right'>
                      <div className='text-sm'>Balance after this expense</div>
                      <div className='font-bold text-green-500'>
                        {convertCurrency(currentAmountAfterExpense)}
                      </div>
                      <div className='mt-2 text-sm'>Current month-to-date income</div>
                      <div className='font-bold text-green-500'>
                        {convertCurrency(getMonthTotals(selectedMonth).totalIncome)}
                      </div>
                    </div>
                  </div>
                  <Button size='xl' onClick={() => setSelectedExpense(null)}>
                    Back to expense audits
                  </Button>
                  <div className='max-h-[55vh] overflow-auto'>
                    <Table>
                      <TableHeader className='sticky top-0 bg-gray-100/95'>
                        <TableRow>
                          <TableHead>Date &amp; time</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className='text-right'>Amount</TableHead>
                          <TableHead className='text-right'>Balance after Expense</TableHead>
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
                              <TableCell
                                className={`text-right font-medium ${
                                  event.kind === "income"
                                    ? "text-green-600"
                                    : event.kind === "bale" || event.kind === "utang"
                                      ? "text-blue-500"
                                      : "text-amber-600"
                                }`}
                              >
                                {event.kind === "bale" || event.kind === "utang" ? "-" : "+"}
                                {convertCurrency(event.amount, false)}
                              </TableCell>
                              <TableCell className='text-right font-semibold text-green-500'>
                                {convertCurrency(event.currentAmount)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={5} className='py-8 text-center text-muted-foreground'>
                              No income or pending-payment records before this expense.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              ) : (
                <>
                  <div className='max-h-[55vh] overflow-auto'>
                    <Table>
                      <TableHeader className='sticky top-0 bg-gray-100/95'>
                        <TableRow>
                          <TableHead>Date &amp; time</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className='text-right'>Total Income before expense</TableHead>
                          <TableHead className='text-right'>Amount</TableHead>
                          <TableHead className='text-right'>Balance after Expense </TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {monthlyAuditItems.length > 0 ? (
                          monthlyAuditItems.map((item) => {
                            const auditEvents = item.expense ? getExpenseAuditEvents(item.expense) : [];
                            const auditEventCount = auditEvents.length;
                            const hasIncome = auditEvents.some((event) => event.kind === "income");
                            const totalIncomeBeforeExpense = auditEvents.reduce(
                              (total, event) => (event.kind === "income" ? total + event.amount : total),
                              0,
                            );

                            return (
                              <TableRow key={item.key}>
                                <TableCell>{dayjs(item.date).format("MMM D, YYYY h:mm A")}</TableCell>
                                <TableCell
                                  className={
                                    item.type === "Bale" || item.type === "Utang"
                                      ? "text-blue-500"
                                      : item.isIncome
                                        ? "text-green-600"
                                        : ""
                                  }
                                >
                                  {item.type}
                                </TableCell>
                                <TableCell className='max-w-72 whitespace-normal'>
                                  {item.description}
                                </TableCell>
                                <TableCell
                                  className={`text-right ${
                                    item.expense ? "font-medium text-green-600" : "text-muted-foreground"
                                  }`}
                                >
                                  {item.expense
                                    ? `+${convertCurrency(totalIncomeBeforeExpense, false)}`
                                    : "—"}
                                </TableCell>
                                <TableCell
                                  className={`text-right font-medium ${
                                    item.type === "Bale" || item.type === "Utang"
                                      ? "text-blue-500"
                                      : item.isIncome
                                        ? "text-green-600"
                                        : "text-red-500"
                                  }`}
                                >
                                  {item.isIncome ? "+" : "-"}
                                  {convertCurrency(item.amount, false)}
                                </TableCell>
                                <TableCell className='text-right font-semibold text-green-500'>
                                  {convertCurrency(item.currentAmount)}
                                </TableCell>
                                <TableCell className='text-right'>
                                  {item.expense && hasIncome && (
                                    <Button size='sm' onClick={() => setSelectedExpense(item.expense)}>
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
                              No expense, bale, utang, or locker entries for this month.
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
    </Card>
  );
}
