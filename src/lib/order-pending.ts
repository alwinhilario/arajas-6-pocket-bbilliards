import dayjs from "dayjs";
import type {
  TInventoryList,
  TOtherOrdersOpts,
  TOtherOrdersOptsData,
  TPaidPendingPaymentList,
} from "@/components/me/tables/types";
import storage, { updateStorageItem } from "@/lib/localforage";
import { PAID_PENDING_PAYMENT_STORAGE_KEY, removePaidPendingPaymentAudit } from "@/lib/pending-payment-audit";

let pendingOrdersSync: Promise<void> = Promise.resolve();

export const hasOrderContent = (item: Partial<TOtherOrdersOptsData> | null | undefined): boolean => {
  if (!item || typeof item !== "object") return false;
  const amount = String(item.amount ?? "");
  return (
    amount.trim().length > 0 ||
    Boolean(item.item && item.item.trim().length > 0) ||
    Boolean(item.name && item.name.trim().length > 0) ||
    Boolean(item.remarks && item.remarks.trim().length > 0)
  );
};

export const isOrderUnpaid = (item: Partial<TOtherOrdersOptsData> | null | undefined): boolean => {
  if (!item || typeof item !== "object" || !item.id) return false;
  if (!item.date || !dayjs(item.date).isValid()) return false;
  if (!hasOrderContent(item)) return false;

  return !item.mop || item.mop.trim().length === 0;
};

export const resolveOrderItemLabel = (
  itemValue: string | undefined,
  inventoryOpts: TInventoryList = [],
): string => {
  if (!itemValue) return "";
  return inventoryOpts.find((option) => option?.value === itemValue)?.label || itemValue;
};

export const toPendingOrderEntry = (
  item: TOtherOrdersOptsData,
  inventoryOpts: TInventoryList = [],
): TOtherOrdersOptsData => ({
  ...item,
  item: resolveOrderItemLabel(item.item, inventoryOpts),
  amount: String(item.amount ?? ""),
  date: item.date || dayjs().format("YYYY/MM/DD hh:mm A"),
  mop: "",
});

export const syncUnpaidOrdersToPending = async (): Promise<void> => {
  const runSync = pendingOrdersSync
    .catch(() => undefined)
    .then(async () => {
      const [storedOrders, storedPending, storedAudit, storedInventory] = await Promise.all([
        storage.getItem<unknown>("other_orders"),
        storage.getItem<unknown>("pending_payment"),
        storage.getItem<unknown>(PAID_PENDING_PAYMENT_STORAGE_KEY),
        storage.getItem<unknown>("inventory_list"),
      ]);

      const ordersList = Array.isArray(storedOrders) ? (storedOrders as TOtherOrdersOpts) : [];
      const pendingList = Array.isArray(storedPending) ? (storedPending as TOtherOrdersOpts) : [];
      const auditList = Array.isArray(storedAudit) ? (storedAudit as TPaidPendingPaymentList) : [];
      const inventoryList = Array.isArray(storedInventory) ? (storedInventory as TInventoryList) : [];

      const existingIds = new Set(pendingList.map((entry) => entry?.id).filter(Boolean));
      const paidAuditIds = new Set(auditList.map((entry) => entry?.id).filter(Boolean));
      const unpaidById = new Map<string, TOtherOrdersOptsData>();

      for (const order of ordersList) {
        if (isOrderUnpaid(order) && order.id) {
          unpaidById.set(order.id, toPendingOrderEntry(order, inventoryList));
        }
      }

      const toAdd = Array.from(unpaidById.values()).filter(
        (entry) => !existingIds.has(entry.id) && !paidAuditIds.has(entry.id),
      );

      const hasPendingUpdates = pendingList.some((entry) => {
        if (!entry || entry.is_plasada || entry.is_table || (entry.mop && entry.mop.length > 0)) {
          return false;
        }
        const latest = unpaidById.get(entry.id);
        if (!latest) return false;
        return (
          entry.name !== latest.name ||
          entry.item !== latest.item ||
          (entry.quantity || "") !== (latest.quantity || "") ||
          String(entry.amount ?? "") !== String(latest.amount ?? "") ||
          (entry.remarks || "") !== (latest.remarks || "") ||
          entry.date !== latest.date
        );
      });

      if (toAdd.length === 0 && !hasPendingUpdates) return;

      await updateStorageItem<TOtherOrdersOpts>(
        "pending_payment",
        (current) => {
          const currentList = Array.isArray(current) ? current : [];
          const syncedList = currentList.map((entry) => {
            if (!entry || entry.is_plasada || entry.is_table || (entry.mop && entry.mop.length > 0)) {
              return entry;
            }
            const latest = unpaidById.get(entry.id);
            return latest ? { ...entry, ...latest } : entry;
          });
          const currentIds = new Set(syncedList.map((entry) => entry?.id).filter(Boolean));
          const uniqueAdditions = toAdd.filter((entry) => !currentIds.has(entry.id));
          return uniqueAdditions.length > 0 ? [...syncedList, ...uniqueAdditions] : syncedList;
        },
        [],
      );
    });

  pendingOrdersSync = runSync;
  return runSync;
};

export const removeOrderFromPending = async (orderId: string): Promise<void> => {
  if (!orderId) return;

  await removePaidPendingPaymentAudit(orderId);
  await updateStorageItem<TOtherOrdersOpts>(
    "pending_payment",
    (current) => (Array.isArray(current) ? current : []).filter((entry) => entry?.id !== orderId),
    [],
  );
};

export const syncOrderItemChange = async (
  item: TOtherOrdersOptsData,
  inventoryOpts: TInventoryList = [],
): Promise<void> => {
  if (!item?.id) return;

  if (item.mop && item.mop.trim().length > 0) {
    await updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (current) => (Array.isArray(current) ? current : []).filter((entry) => entry?.id !== item.id),
      [],
    );
    return;
  }

  await removePaidPendingPaymentAudit(item.id);
  if (!hasOrderContent(item)) {
    await updateStorageItem<TOtherOrdersOpts>(
      "pending_payment",
      (current) => (Array.isArray(current) ? current : []).filter((entry) => entry?.id !== item.id),
      [],
    );
    return;
  }

  const nextPending = toPendingOrderEntry(item, inventoryOpts);

  await updateStorageItem<TOtherOrdersOpts>(
    "pending_payment",
    (current) => {
      const currentList = Array.isArray(current) ? current : [];
      const exists = currentList.some((entry) => entry?.id === item.id);
      if (exists) {
        return currentList.map((entry) => (entry?.id === item.id ? { ...entry, ...nextPending } : entry));
      }
      return [...currentList, nextPending];
    },
    [],
  );
};
