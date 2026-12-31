import dayjs from "dayjs";
import type { TOtherOrdersOpts, TTableOpts, TTableOptsData } from "@/components/me/tables/types";
import { updateStorageItem } from "@/lib/localforage";
import { formatPendingRemarksWithMemberName, settleMembershipForPaidTableIds } from "@/lib/membership-rewards";
import { settlePaidPendingPaymentAudit } from "@/lib/pending-payment-audit";
import { convertCurrency, getTotalAmount, parseAmount, roundToCentavos } from "@/lib/utils";

const updatedAtNow = () => dayjs().format("MMM DD, YYYY - hh:mm A");

/**
 * Adds the date each pending payment counts against. Table sales are dated by time in, so their
 * unpaid balance must use time in too; otherwise a table that runs past the daily reset splits across two days.
 */
export const withRevenueDate = (payments: TOtherOrdersOpts, tables: TTableOpts) => {
  const timeInById = new Map(
    (Array.isArray(tables) ? tables : []).filter((table) => table?.id && table.in).map((table) => [table.id, table.in]),
  );
  return payments.map((payment) => ({
    ...payment,
    revenue_date: (payment.is_table && timeInById.get(payment.id)) || payment.date,
  }));
};

/** Saves an edited timed-out table and keeps its pending balance in step with what is still unpaid. */
export const saveTimedOutTable = async (table: TTableOptsData, data: TTableOptsData): Promise<void> => {
  const totalDue = parseAmount(data?.amount);
  const remainingDue = roundToCentavos(Math.max(0, totalDue - getTotalAmount(data?.mop)));
  // Keep earlier pending payments on the table when a new balance is paid later.
  const mop = (
    remainingDue > 0
      ? data?.mop?.map((entry) =>
          entry?.remarks === "Pending payment"
            ? { ...entry, remarks: "Settled pending payment" }
            : entry,
        )
      : data?.mop
  ) as TTableOptsData["mop"];

  if (remainingDue > 0) await settlePaidPendingPaymentAudit(data.id);

  await updateStorageItem<TTableOpts>(
    "all_tables_list",
    (current) =>
      current.map((item) =>
        data?.id === item?.id
          ? { ...item, ...data, mop, updated_at: updatedAtNow() }
          : item,
      ),
    [],
  );

  let hadPending = false;
  await updateStorageItem<TOtherOrdersOpts>(
    "pending_payment",
    (pendingPayments) => {
      hadPending = pendingPayments.some((payment) => payment.id === data?.id);
      const others = pendingPayments.filter((payment) => payment.id !== data?.id);
      if (remainingDue <= 0) return others;

      const existing = pendingPayments.find((payment) => payment.id === data?.id);
      return [
        ...others,
        {
          ...table,
          ...existing,
          ...data,
          id: data.id,
          name: existing?.name || table.label,
          value: table.label,
          item: existing?.item || "N/A",
          amount: String(remainingDue),
          date: data?.out || existing?.date || table.out,
          remarks: formatPendingRemarksWithMemberName(data?.remarks, data?.membership_user_name),
          mop: "",
          is_table: true,
        },
      ];
    },
    [],
  );

  // The edit (for example a member discount) cleared the balance, so the table is now fully paid.
  if (hadPending && remainingDue <= 0) await settleMembershipForPaidTableIds([data.id]);
};

/**
 * Deletes a table's unpaid balance. The session stays in the table history, but its amount drops to
 * what was actually paid; otherwise the deleted balance would be counted as income.
 */
export const deleteTablePending = async (tableId: string, unpaidAmount: number): Promise<void> => {
  if (!tableId) return;

  await updateStorageItem<TTableOpts>(
    "all_tables_list",
    (current) =>
      current.map((table) =>
        table?.id === tableId
          ? {
              ...table,
              amount: String(roundToCentavos(Math.max(0, parseAmount(table.amount) - unpaidAmount))),
              remarks: [table.remarks, `Deleted unpaid ${convertCurrency(unpaidAmount)}`].filter(Boolean).join(" - "),
              updated_at: updatedAtNow(),
            }
          : table,
      ),
    [],
  );
  await updateStorageItem<TOtherOrdersOpts>(
    "pending_payment",
    (current) => current.filter((payment) => payment?.id !== tableId),
    [],
  );
};
