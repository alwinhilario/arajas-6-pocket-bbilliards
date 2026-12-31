import dayjs from "dayjs";
import type {
  TInventoryList,
  TLockerList,
  TLockerPayment,
  TOtherOrdersOptsData,
  TOutList,
  TPaidPendingPaymentList,
  TTableOpts,
  TTableOptsData,
} from "@/components/me/tables/types";
import storage, { updateStorageItem } from "@/lib/localforage";
import { LOCKER_STORAGE_KEY } from "@/lib/locker-utils";
import { settleMembershipForPaidTableIds } from "@/lib/membership-rewards";
import { removeOrderFromPending, syncOrderItemChange, toPendingOrderEntry } from "@/lib/order-pending";
import { PAID_PENDING_PAYMENT_STORAGE_KEY, recordPaidPendingPayments } from "@/lib/pending-payment-audit";
import { removePlasadaFromPending, syncPlasadaItemChange, toPendingPlasadaOrder } from "@/lib/plasada-pending";
import { deleteTablePending, saveTimedOutTable } from "@/lib/table-pending";
import { getTotalAmount, parseAmount } from "@/lib/utils";

const upsert = <T extends { id?: string }>(key: string, record: T) =>
  updateStorageItem<T[]>(
    key,
    (current) =>
      current.some((item) => item?.id === record.id)
        ? current.map((item) => (item?.id === record.id ? { ...item, ...record } : item))
        : [...current, record],
    [],
  );

const remove = (key: string, id: string) =>
  updateStorageItem<{ id?: string }[]>(key, (current) => current.filter((item) => item?.id !== id), []);

/** The month's income reads the amount of a balance paid later from this copy, so an edit must reach it too. */
const updatePaidPending = (entry: TOtherOrdersOptsData) =>
  updateStorageItem<TPaidPendingPaymentList>(
    PAID_PENDING_PAYMENT_STORAGE_KEY,
    (current) =>
      current.map((payment) => (payment.id === entry.id && !payment.settled ? { ...payment, ...entry } : payment)),
    [],
  );

const isPaid = (record?: { mop?: string } | null) => Boolean(record?.mop?.trim());

export const saveOrder = async (
  order: TOtherOrdersOptsData,
  previous: TOtherOrdersOptsData | null,
  inventory: TInventoryList,
) => {
  if (isPaid(order)) {
    const entry = { ...toPendingOrderEntry(order, inventory), mop: order.mop };
    // An unpaid order that is paid now counts as money received today, like on the Orders screen.
    if (previous && !isPaid(previous)) await recordPaidPendingPayments([entry]);
    else await updatePaidPending(entry);
  }
  await upsert("other_orders", order);
  await syncOrderItemChange(order, inventory);
};

export const savePlasada = async (record: TOutList[number], previous: TOutList[number] | null) => {
  await upsert("plasada_list", record);
  if (previous && isPaid(previous) && isPaid(record)) {
    await updatePaidPending({ ...toPendingPlasadaOrder(record), mop: record.mop || "" });
  } else {
    await syncPlasadaItemChange(record);
  }
};

export const saveExpense = async (record: TOutList[number], isNew = false) => {
  await upsert("out_list", record);
  if (!isNew) return;
  await updateStorageItem<unknown[]>(
    "aggregate_list",
    (current) => [...current, { date: dayjs().format("MMM DD, YYYY hh:mm A"), id: record.id }],
    [],
  );
};
export const saveRemark = (record: TOutList[number]) => upsert("remarks_list", record);

/** Saves an edited session. A member on a fully paid one gets the stamps and uses the rewards, once per session. */
export const saveTable = async (table: TTableOptsData, changes: TTableOptsData) => {
  await saveTimedOutTable(table, changes);
  const isFullyPaid = getTotalAmount(changes.mop) >= parseAmount(changes.amount);
  if (changes.membership_user_id && isFullyPaid) await settleMembershipForPaidTableIds([changes.id]);
};

/** Adds a finished session. Anything left unpaid goes to Pending Payment. */
export const addFinishedTable = async (table: TTableOptsData) => {
  await upsert("all_tables_list", table);
  await saveTable(table, table);
};

export const deleteExpense = (id: string) => remove("out_list", id);
export const deleteRemark = (id: string) => remove("remarks_list", id);

// The source goes first: an unpaid order or plasada still in its list is synced back to pending.
export const deleteOrder = async (id: string) => {
  await remove("other_orders", id);
  await removeOrderFromPending(id);
};

export const deletePlasada = async (id: string) => {
  await remove("plasada_list", id);
  await removePlasadaFromPending(id);
};

/** Deletes a session with its unpaid balance and every payment recorded for it. */
export const deleteTable = async (id: string) => {
  await remove("all_tables_list", id);
  await remove("pending_payment", id);
  await remove(PAID_PENDING_PAYMENT_STORAGE_KEY, id);
};

export const deletePending = async (entry: TOtherOrdersOptsData) => {
  if (entry.is_table) await deleteTablePending(entry.id, parseAmount(entry.amount));
  else if (entry.is_plasada) await deletePlasada(entry.id);
  else await deleteOrder(entry.id);
};

export const getTableRecord = async (id: string) =>
  ((await storage.getItem<TTableOpts>("all_tables_list")) || []).find((table) => table?.id === id);

const updateLockerPayments = (
  lockerId: string,
  update: (payments: TLockerPayment[]) => TLockerPayment[],
) =>
  updateStorageItem<TLockerList>(
    LOCKER_STORAGE_KEY,
    (current) =>
      current.map((locker) =>
        locker.id === lockerId
          ? { ...locker, payments: update(locker.payments || []), updatedAt: new Date().toISOString() }
          : locker,
      ),
    [],
  );

export const addLockerPayment = (lockerId: string, payment: TLockerPayment) =>
  updateLockerPayments(lockerId, (payments) => [...payments, payment]);

export const editLockerPayment = (lockerId: string, id: string, changes: Partial<TLockerPayment>) =>
  updateLockerPayments(lockerId, (payments) =>
    payments.map((payment) => (payment.id === id ? { ...payment, ...changes } : payment)),
  );

export const deleteLockerPayment = (lockerId: string, id: string) =>
  updateLockerPayments(lockerId, (payments) => payments.filter((payment) => payment.id !== id));
