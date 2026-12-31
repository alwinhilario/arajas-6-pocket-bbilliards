import type { TTableOptsData } from "@/components/me/tables/types";
import { getTotalAmount, parseAmount } from "@/lib/utils";

type Payments = TTableOptsData["mop"][number][];

/** Orders on a table that were already paid on their own, before the table is timed out. */
export const getPaidOrders = (table?: Pick<TTableOptsData, "others"> | null) =>
  (table?.others || []).filter((order) => order?.mop && parseAmount(order.amount) > 0);

/** What was paid for single orders, one payment per method. */
export const getOrderPayments = (table?: Pick<TTableOptsData, "others"> | null): Payments => {
  const paid = getPaidOrders(table);
  return [...new Set(paid.map((order) => order.mop || ""))].map((label) => ({
    label,
    amount: String(getTotalAmount(paid.filter((order) => order.mop === label))),
    remarks: "Paid orders",
  }));
};

/** Every payment for a table being timed out: the orders paid earlier plus what is paid now. */
export const withOrderPayments = (table: TTableOptsData): TTableOptsData["mop"] => {
  const orderPayments = getOrderPayments(table);
  if (orderPayments.length === 0) return table.mop;
  const paidNow = (Array.isArray(table.mop) ? table.mop : []).filter((payment) => parseAmount(payment?.amount) > 0);
  return [...orderPayments, ...paidNow] as unknown as TTableOptsData["mop"];
};
